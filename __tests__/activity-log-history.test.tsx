import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { issueWorkerEvacuationQrToken } from '../src/api/services/evacuation-qr-service';
import {
  checkInOutHistoryRepository,
  clearProfileCacheForTests,
  evacuationHistoryRepository,
  resetDatabaseForTests,
  seedCheckInOutHistoryIfEmpty,
  seedDatabase,
} from '../src/db';
import { ActivityLogScreen } from '../src/screens/activity-log-screen';
import { useAlarmStore } from '../src/store/use-alarm-store';
import { useAuthStore } from '../src/store/use-auth-store';
import { useGateStore } from '../src/store/use-gate-store';

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => undefined),
    removeItem: jest.fn(async () => undefined),
  },
}));

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

function getRenderedText(tree: ReactTestRenderer.ReactTestRenderer): string {
  return tree.root
    .findAllByType(Text)
    .map(node => node.props.children)
    .flat(Infinity)
    .join(' ');
}

async function renderActivityScreen() {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(<ActivityLogScreen />);
  });
  await ReactTestRenderer.act(async () => {
    await Promise.resolve();
  });
  return tree;
}

describe('ActivityLogScreen WatermelonDB seeding, per-worker scoping, and role behavior', () => {
  beforeEach(async () => {
    clearProfileCacheForTests();
    await resetDatabaseForTests();
    useAuthStore.getState().clearSession();
    useAlarmStore.getState().resetAlarms();
    useGateStore.setState({
      attendanceByWorker: {},
      activityLog: [],
      usedPasses: {},
      hasHydrated: false,
      storageError: null,
    });
  });

  test('seeds realistic previous-day check-in/out history only when table is empty', async () => {
    expect(await checkInOutHistoryRepository.count()).toBe(0);

    await seedDatabase();
    const initialCount = await checkInOutHistoryRepository.count();
    expect(initialCount).toBeGreaterThan(0);

    // Every seeded worker gets previous-day check-in & check-out entries.
    const alexHistory = await checkInOutHistoryRepository.listByWorker('W001');
    const priyaHistory = await checkInOutHistoryRepository.listByWorker('W004');
    expect(alexHistory.length).toBeGreaterThanOrEqual(4);
    expect(priyaHistory.length).toBeGreaterThanOrEqual(4);
    expect(alexHistory.some(entry => entry.action === 'CHECK_IN')).toBe(true);
    expect(alexHistory.some(entry => entry.action === 'CHECK_OUT')).toBe(true);

    // Calling seed again when table is non-empty is a strict no-op.
    expect(await seedCheckInOutHistoryIfEmpty()).toBe(0);
    expect(await checkInOutHistoryRepository.count()).toBe(initialCount);
  });

  test('scopes ActivityLogScreen strictly to the logged-in worker and shows site-wide history for managers', async () => {
    await seedDatabase();
    await useGateStore.getState().hydrateFromDatabase('alex@example.com');

    // 1. Worker A (Alex Perera, W001) sees only W001 history — never Priya (W004).
    useAuthStore.setState({
      user: {
        id: 'user-alex',
        email: 'alex@example.com',
        name: 'Alex Perera',
        role: 'worker',
      },
      role: 'worker',
    });

    const alexTree = await renderActivityScreen();
    const alexText = getRenderedText(alexTree);
    expect(alexText).toContain('Alex Perera');
    expect(alexText).toContain('W001');
    expect(alexText).toContain('Yesterday');
    expect(alexText).not.toContain('Priya Nair');
    expect(alexText).not.toContain('W004');
    expect(alexText).not.toContain('No Attendance History Yet');
    await ReactTestRenderer.act(async () => {
      alexTree.unmount();
    });

    // 2. Worker B (Priya Nair, W004) sees only W004 history — never Alex (W001).
    useAuthStore.setState({
      user: {
        id: 'user-priya-nair',
        email: 'priya.nair@example.com',
        name: 'Priya Nair',
        role: 'worker',
      },
      role: 'worker',
    });
    await useGateStore.getState().hydrateFromDatabase('priya.nair@example.com');

    const priyaTree = await renderActivityScreen();
    const priyaText = getRenderedText(priyaTree);
    expect(priyaText).toContain('Priya Nair');
    expect(priyaText).toContain('W004');
    expect(priyaText).not.toContain('Alex Perera');
    expect(priyaText).not.toContain('W001');
    await ReactTestRenderer.act(async () => {
      priyaTree.unmount();
    });

    // 3. Manager (Nadia Fernando, M001) sees site-wide history across workers.
    useAuthStore.setState({
      user: {
        id: 'user-site-manager',
        email: 'site.manager@example.com',
        name: 'Nadia Fernando',
        role: 'manager',
      },
      role: 'manager',
    });
    await useGateStore
      .getState()
      .hydrateFromDatabase('site.manager@example.com');

    const managerTree = await renderActivityScreen();
    const managerText = getRenderedText(managerTree);
    expect(managerText).toContain('Alex Perera');
    expect(managerText).toContain('Priya Nair');
    expect(managerText).toContain('Site-wide · Saved on this device');
    await ReactTestRenderer.act(async () => {
      managerTree.unmount();
    });
  });

  test('shows worker-scoped evacuation and evacuation QR history without leaking other workers tokens', async () => {
    await seedDatabase();
    const issuedAt = Date.now() - 3_600_000;

    await evacuationHistoryRepository.recordEvacuation({
      alarmId: 'EVAC-ACT-01',
      siteId: 'SITE-1',
      message: 'Activity evacuation audit',
      status: 'CLEARED',
      receivedAt: issuedAt,
      clearedAt: issuedAt + 600_000,
    });
    const priyaToken = await issueWorkerEvacuationQrToken({
      alarmId: 'EVAC-ACT-01',
      workerId: 'W004',
      issuedAt,
    });
    const alexToken = await issueWorkerEvacuationQrToken({
      alarmId: 'EVAC-ACT-01',
      workerId: 'W001',
      issuedAt,
    });

    useAuthStore.setState({
      user: {
        id: 'user-priya-nair',
        email: 'priya.nair@example.com',
        name: 'Priya Nair',
        role: 'worker',
      },
      role: 'worker',
    });
    await useGateStore.getState().hydrateFromDatabase('priya.nair@example.com');

    const tree = await renderActivityScreen();
    const text = getRenderedText(tree);
    expect(text).toContain('Evacuation & QR History');
    expect(text).toContain('EVAC-ACT-01');
    expect(text).toContain(priyaToken.token);
    expect(text).not.toContain(alexToken.token);

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });

  test('shows worker-friendly empty state when a worker has no attendance entries', async () => {
    await seedDatabase();
    await checkInOutHistoryRepository.clearAll();
    useGateStore.setState({
      activityLog: [],
      attendanceByWorker: {},
      hasHydrated: true,
    });

    useAuthStore.setState({
      user: {
        id: 'user-priya-nair',
        email: 'priya.nair@example.com',
        name: 'Priya Nair',
        role: 'worker',
      },
      role: 'worker',
    });

    const tree = await renderActivityScreen();
    const text = getRenderedText(tree);
    expect(text).toContain('No Attendance History Yet');
    expect(text).toContain(
      'Your check-ins and check-outs will appear here once scanned by a manager.',
    );
    expect(text).not.toContain('Scan a valid pass in the Scanner tab');

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });
});
