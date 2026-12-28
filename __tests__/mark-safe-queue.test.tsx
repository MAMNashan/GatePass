import React from 'react';
import { Animated, Text } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  flushPendingMarkSafeQueue,
  MAX_AUTO_FLUSH_ATTEMPTS,
  OFFLINE_PENDING_MESSAGE,
  retryMarkSafeQueueItem,
  submitMarkSafeConfirmation,
} from '../src/api/services/mark-safe-queue-service';
import { publishMarkSafe } from '../src/api/services/mqtt-service';
import { resetAlarmSoundForTests } from '../src/api/services/alarm-sound';
import { EmergencyOverlay } from '../src/components/emergency-overlay';
import { resetDatabaseForTests } from '../src/db';
import {
  flushAlarmDatabaseWrites,
  useAlarmStore,
} from '../src/store/use-alarm-store';
import {
  buildMarkSafeQueueKey,
  MARK_SAFE_QUEUE_STORAGE_KEY,
  useMarkSafeQueueStore,
} from '../src/store/use-mark-safe-queue-store';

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

jest.mock('react-native-qrcode-svg', () => {
  const ReactLib = require('react');
  const { View } = require('react-native');
  return (props: Record<string, unknown>) =>
    ReactLib.createElement(View, { testID: 'qr-code', ...props });
});

jest.mock('../src/api/services/mqtt-service', () => ({
  publishMarkSafe: jest.fn(),
}));

function getAllText(tree: ReactTestRenderer.ReactTestRenderer): string {
  return tree.root
    .findAllByType(Text)
    .map(node => node.props.children)
    .flat(Infinity)
    .join(' ');
}

describe('W2-08: Offline Mark Safe Queue', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    resetAlarmSoundForTests();
    await resetDatabaseForTests();
    useAlarmStore.getState().resetAlarms();
    useMarkSafeQueueStore.getState().clearQueue();
  });

  afterEach(async () => {
    resetAlarmSoundForTests();
    await flushAlarmDatabaseWrites();
    useAlarmStore.getState().resetAlarms();
    useMarkSafeQueueStore.getState().clearQueue();
    jest.restoreAllMocks();
  });

  test('persists offline Mark Safe submissions as pending and suppresses duplicate alarmId + workerId entries', async () => {
    const offlinePublisher = jest.fn(async () => {
      throw new Error(
        'Not connected to MQTT broker. Wait for reconnection and try again.',
      );
    });

    const first = await submitMarkSafeConfirmation({
      alarmId: 'EVAC-OFFLINE-1',
      workerId: 'W001',
      workerName: 'Alex Perera',
      timestamp: 1_798_600_000_000,
      publisher: offlinePublisher,
    });

    expect(first.status).toBe('pending');
    expect(first.deduplicated).toBe(false);
    expect(first.item.id).toBe(buildMarkSafeQueueKey('EVAC-OFFLINE-1', 'W001'));
    expect(first.item.lastError).toBe(OFFLINE_PENDING_MESSAGE);
    expect(useMarkSafeQueueStore.getState().items).toHaveLength(1);

    // Persisted to AsyncStorage for cold restart survival.
    expect(AsyncStorage.setItem).toHaveBeenCalledWith(
      MARK_SAFE_QUEUE_STORAGE_KEY,
      expect.stringContaining('EVAC-OFFLINE-1'),
    );

    // Repeated tap for same alarmId + workerId never creates a duplicate entry.
    const second = await submitMarkSafeConfirmation({
      alarmId: 'EVAC-OFFLINE-1',
      workerId: 'W001',
      workerName: 'Alex Perera',
      timestamp: 1_798_600_005_000,
      isOnline: false,
      publisher: offlinePublisher,
    });

    expect(second.deduplicated).toBe(true);
    expect(second.status).toBe('pending');
    expect(useMarkSafeQueueStore.getState().items).toHaveLength(1);

    // Distinct alarmId for same worker is tracked separately.
    await submitMarkSafeConfirmation({
      alarmId: 'EVAC-OFFLINE-2',
      workerId: 'W001',
      workerName: 'Alex Perera',
      timestamp: 1_798_600_010_000,
      isOnline: false,
      publisher: offlinePublisher,
    });
    expect(useMarkSafeQueueStore.getState().items).toHaveLength(2);
  });

  test('auto-flushes pending items chronologically on reconnect, updates status to sent, and prevents concurrent duplicate publishes', async () => {
    useAlarmStore.getState().receiveAlarm({
      alarmId: 'EVAC-FLUSH-2',
      message: 'Active flush evacuation',
    });

    await submitMarkSafeConfirmation({
      alarmId: 'EVAC-FLUSH-1',
      workerId: 'W001',
      workerName: 'Alex Perera',
      timestamp: 1_798_610_000_000,
      isOnline: false,
    });
    await submitMarkSafeConfirmation({
      alarmId: 'EVAC-FLUSH-2',
      workerId: 'W001',
      workerName: 'Alex Perera',
      timestamp: 1_798_610_005_000,
      isOnline: false,
    });

    const publishedOrder: string[] = [];
    const onlinePublisher = jest.fn(
      async (workerId: string, time = Date.now(), metadata?: { alarmId?: string }) => {
        publishedOrder.push(`${metadata?.alarmId ?? ''}:${workerId}`);
        return { workerId, time, alarmId: metadata?.alarmId };
      },
    );

    // Concurrent reconnect flushes share one in-flight execution.
    const [resultA, resultB] = await Promise.all([
      flushPendingMarkSafeQueue(onlinePublisher),
      flushPendingMarkSafeQueue(onlinePublisher),
    ]);

    expect(resultA).toEqual({ attempted: 2, sent: 2, pending: 0, failed: 0 });
    expect(resultB).toEqual(resultA);
    expect(publishedOrder).toEqual(['EVAC-FLUSH-1:W001', 'EVAC-FLUSH-2:W001']);
    expect(onlinePublisher).toHaveBeenCalledTimes(2);

    const items = useMarkSafeQueueStore.getState().items;
    expect(items.every(item => item.status === 'sent')).toBe(true);
    expect(items.every(item => item.sentAt !== null)).toBe(true);
    expect(useAlarmStore.getState().markSafeStatus).toBe('confirmed');

    // Re-submitting an already-sent alarmId + workerId is suppressed cleanly.
    const duplicateAfterSent = await submitMarkSafeConfirmation({
      alarmId: 'EVAC-FLUSH-2',
      workerId: 'W001',
      publisher: onlinePublisher,
    });
    expect(duplicateAfterSent.deduplicated).toBe(true);
    expect(duplicateAfterSent.status).toBe('sent');
    expect(onlinePublisher).toHaveBeenCalledTimes(2);
  });

  test('marks non-offline errors or exhausted auto-retries as failed and supports manual retry to sent', async () => {
    const failingPublisher = jest.fn(async () => {
      throw new Error('Broker rejected QoS 1 publish (ACL denied)');
    });

    const failedResult = await submitMarkSafeConfirmation({
      alarmId: 'EVAC-FAIL-1',
      workerId: 'W004',
      workerName: 'Priya Nair',
      timestamp: 1_798_620_000_000,
      publisher: failingPublisher,
    });

    expect(failedResult.status).toBe('failed');
    expect(failedResult.error).toContain('ACL denied');
    expect(
      useMarkSafeQueueStore
        .getState()
        .getItemByAlarmAndWorker('EVAC-FAIL-1', 'W004'),
    ).toMatchObject({
      status: 'failed',
      lastError: 'Broker rejected QoS 1 publish (ACL denied)',
    });

    // Manual retry succeeds and updates status to sent.
    const recoveredPublisher = jest.fn(
      async (workerId: string, time = Date.now()) => ({ workerId, time }),
    );
    const retried = await retryMarkSafeQueueItem('EVAC-FAIL-1', {
      workerId: 'W004',
      publisher: recoveredPublisher,
    });

    expect(retried?.status).toBe('sent');
    expect(recoveredPublisher).toHaveBeenCalledTimes(1);
    expect(
      useMarkSafeQueueStore
        .getState()
        .getItemByAlarmAndWorker('EVAC-FAIL-1', 'W004')?.status,
    ).toBe('sent');

    // Repeated offline flush failures eventually transition to failed after MAX_AUTO_FLUSH_ATTEMPTS.
    await submitMarkSafeConfirmation({
      alarmId: 'EVAC-RETRY-CAP',
      workerId: 'W004',
      isOnline: false,
    });
    const offlinePublisher = jest.fn(async () => {
      throw new Error('Network connection timed out');
    });

    for (let attempt = 1; attempt < MAX_AUTO_FLUSH_ATTEMPTS; attempt += 1) {
      const flushRes = await flushPendingMarkSafeQueue(offlinePublisher);
      expect(flushRes.pending).toBe(1);
      expect(flushRes.failed).toBe(0);
    }

    const finalFlush = await flushPendingMarkSafeQueue(offlinePublisher);
    expect(finalFlush.failed).toBe(1);
    expect(
      useMarkSafeQueueStore
        .getState()
        .getItemByAlarmAndWorker('EVAC-RETRY-CAP', 'W004')?.status,
    ).toBe('failed');
  });

  test('displays pending, failed, retry, and sent states in EmergencyOverlay', async () => {
    jest.spyOn(Animated, 'loop').mockImplementation(() => ({
      start: jest.fn(),
      stop: jest.fn(),
      reset: jest.fn(),
    }));

    useAlarmStore.getState().receiveAlarm({
      alarmId: 'EVAC-UI-QUEUE-1',
      message: 'Overlay queue feedback test',
    });

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(<EmergencyOverlay />);
    });

    // 1. Offline tap -> shows Pending card and persists queued entry.
    jest
      .mocked(publishMarkSafe)
      .mockRejectedValueOnce(new Error('Not connected to MQTT broker.'));

    const [markSafeBtn] = tree.root.findAllByProps({
      accessibilityLabel: 'MARK SAFE',
    });
    await ReactTestRenderer.act(async () => {
      await markSafeBtn.props.onPress();
    });

    expect(
      tree.root.findByProps({ testID: 'mark-safe-pending-card' }),
    ).toBeTruthy();
    expect(getAllText(tree)).toContain('Pending');

    // 2. Manual retry fails with broker error -> shows Failed card with Retry button.
    jest
      .mocked(publishMarkSafe)
      .mockRejectedValueOnce(new Error('Server 503 unavailable'));

    const [retryPendingBtn] = tree.root.findAllByProps({
      accessibilityLabel: 'Retry Mark Safe',
    });
    await ReactTestRenderer.act(async () => {
      await retryPendingBtn.props.onPress();
    });

    expect(
      tree.root.findByProps({ testID: 'mark-safe-failed-card' }),
    ).toBeTruthy();
    expect(getAllText(tree)).toContain('Server 503 unavailable');

    // 3. Manual retry succeeds -> updates to Sent confirmation card.
    jest.mocked(publishMarkSafe).mockResolvedValueOnce({
      workerId: 'W001',
      time: 1_798_630_000_000,
    });

    const [retryFailedBtn] = tree.root.findAllByProps({
      accessibilityLabel: 'Retry Mark Safe',
    });
    await ReactTestRenderer.act(async () => {
      await retryFailedBtn.props.onPress();
    });

    expect(
      tree.root.findByProps({ testID: 'mark-safe-sent-card' }),
    ).toBeTruthy();
    expect(getAllText(tree)).toContain('You are marked safe');
    expect(getAllText(tree)).toContain('Sent');

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });
});
