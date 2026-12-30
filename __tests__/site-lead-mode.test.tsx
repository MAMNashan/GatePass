import NetInfo, {
  NetInfoState,
  NetInfoStateType,
} from '@react-native-community/netinfo';
import React from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react-native';
import {
  buildSiteLeadCandidates,
  executeSiteLeadTransition,
  formatWorkerBadgeId,
  resolveSiteLeadWorkerScan,
  retrySiteLeadQueue,
  searchSiteLeadWorkers,
  SITE_LEAD_DEFAULT_GATE_ID,
} from '../src/api/services/site-lead-attendance-service';
import { APP_CONFIG } from '../src/constants/config';
import { ensureDatabaseSeeded, resetDatabaseForTests } from '../src/db';
import { SiteLeadModeScreen } from '../src/screens/site-lead-mode-screen';
import { useGateStore } from '../src/store/use-gate-store';
import { useSiteLeadStore } from '../src/store/use-site-lead-store';
import { SiteLeadWorkerCandidate } from '../src/types/site-lead';
import { WorkerAttendanceSummary } from '../src/utils/attendance-summary';
import { createQrPassPayload } from '../src/utils/qr-validator';

jest.mock('@react-native-async-storage/async-storage', () => {
  let store: Record<string, string> = {};
  return {
    __esModule: true,
    default: {
      getItem: jest.fn(async (key: string) => store[key] ?? null),
      setItem: jest.fn(async (key: string, value: string) => {
        store[key] = value;
      }),
      removeItem: jest.fn(async (key: string) => {
        delete store[key];
      }),
      clear: jest.fn(async () => {
        store = {};
      }),
    },
  };
});

const mockShareAttendanceEntry = jest.fn(async () => undefined);
jest.mock('../src/api/services/attendance-sync-service', () => ({
  shareAttendanceEntry: (...args: []) => mockShareAttendanceEntry(...args),
}));

let mockCameraStatus = 'granted';
const mockRequestCameraPermission = jest.fn(async () => 'granted');

jest.mock('react-native-vision-camera', () => ({
  Camera: {
    getCameraPermissionStatus: () => mockCameraStatus,
    requestCameraPermission: () => mockRequestCameraPermission(),
  },
}));

const ONLINE_NETWORK_STATE: NetInfoState = {
  type: NetInfoStateType.wifi,
  isConnected: true,
  isInternetReachable: true,
  details: {
    isConnectionExpensive: false,
    ssid: null,
    bssid: null,
    strength: null,
    ipAddress: null,
    subnet: null,
    frequency: null,
    linkSpeed: null,
    rxLinkSpeed: null,
    txLinkSpeed: null,
  },
};

const OFFLINE_NETWORK_STATE: NetInfoState = {
  type: NetInfoStateType.none,
  isConnected: false,
  isInternetReachable: false,
  details: null,
};

let mockNetworkState: NetInfoState = ONLINE_NETWORK_STATE;
const mockNetworkListeners = new Set<(state: NetInfoState) => void>();

jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  NetInfoStateType: {
    none: 'none',
    wifi: 'wifi',
    cellular: 'cellular',
  },
  NetInfoCellularGeneration: {
    '2g': '2g',
    '3g': '3g',
  },
  default: {
    fetch: jest.fn(async () => mockNetworkState),
    refresh: jest.fn(async () => mockNetworkState),
    addEventListener: jest.fn((listener: (state: NetInfoState) => void) => {
      mockNetworkListeners.add(listener);
      return () => {
        mockNetworkListeners.delete(listener);
      };
    }),
  },
}));

const mockWindow = { width: 1024, height: 768, scale: 2, fontScale: 1 };

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

function setOnline(online: boolean): void {
  mockNetworkState = online ? ONLINE_NETWORK_STATE : OFFLINE_NETWORK_STATE;
  jest.mocked(NetInfo.fetch).mockResolvedValue(mockNetworkState);
  for (const listener of mockNetworkListeners) {
    listener(mockNetworkState);
  }
}

function makeSummary(
  overrides: Partial<WorkerAttendanceSummary>,
): WorkerAttendanceSummary {
  return {
    workerId: 'W001',
    workerName: 'Alex Perera',
    siteId: APP_CONFIG.CURRENT_SITE_ID,
    firstCheckInAt: null,
    lastCheckOutAt: null,
    tripCount: 0,
    totalDurationMs: 0,
    currentStatus: 'not_arrived',
    sessions: [],
    checkInCount: 0,
    checkOutCount: 0,
    dayStart: 0,
    ...overrides,
  };
}

describe('site-lead-attendance-service', () => {
  beforeEach(() => {
    mockShareAttendanceEntry.mockReset();
    mockShareAttendanceEntry.mockResolvedValue(undefined);
    useGateStore.setState({
      attendanceByWorker: {},
      activityLog: [],
      usedPasses: {},
      hasHydrated: true,
      storageError: null,
    });
    useSiteLeadStore.getState().resetSiteLeadQueue();
  });

  test('maps worker statuses (In / Out / Unknown) and searches by name, worker ID, and badge', () => {
    const candidates = buildSiteLeadCandidates(
      [
        makeSummary({
          workerId: 'W001',
          workerName: 'Alex Perera',
          currentStatus: 'on_site',
          firstCheckInAt: 10_000,
        }),
        makeSummary({
          workerId: 'W002',
          workerName: 'Maya Silva',
          currentStatus: 'checked_out',
          lastCheckOutAt: 20_000,
        }),
        makeSummary({
          workerId: 'W004',
          workerName: 'Priya Nair',
          currentStatus: 'not_arrived',
        }),
      ],
      {
        W001: 'CHECKED_IN',
        W002: 'CHECKED_OUT',
      },
    );

    expect(candidates.map(c => [c.workerId, c.badgeId, c.attendanceStatus])).toEqual([
      ['W001', 'BADGE-W001', 'IN'],
      ['W002', 'BADGE-W002', 'OUT'],
      ['W004', 'BADGE-W004', 'UNKNOWN'],
    ]);

    expect(searchSiteLeadWorkers(candidates, 'maya')).toHaveLength(1);
    expect(searchSiteLeadWorkers(candidates, 'w004')[0].name).toBe(
      'Priya Nair',
    );
    expect(searchSiteLeadWorkers(candidates, 'badge-w001')[0].workerId).toBe(
      'W001',
    );
    expect(searchSiteLeadWorkers(candidates, 'nonexistent')).toHaveLength(0);
  });

  test('resolves QR pass and badge scans and reports invalid, expired, wrong-site, and unknown scans', () => {
    const candidates: SiteLeadWorkerCandidate[] = [
      {
        workerId: 'W001',
        badgeId: formatWorkerBadgeId('W001'),
        name: 'Alex Perera',
        siteId: APP_CONFIG.CURRENT_SITE_ID,
        attendanceStatus: 'UNKNOWN',
        lastEventAt: null,
      },
      {
        workerId: 'W003',
        badgeId: formatWorkerBadgeId('W003'),
        name: 'Liam Fernando',
        siteId: 'SITE-2',
        attendanceStatus: 'UNKNOWN',
        lastEventAt: null,
      },
    ];

    const now = 1_798_000_000_000;
    const validQr = JSON.stringify(
      createQrPassPayload('W001', APP_CONFIG.CURRENT_SITE_ID, now),
    );
    expect(
      resolveSiteLeadWorkerScan(
        validQr,
        candidates,
        APP_CONFIG.CURRENT_SITE_ID,
        now + 1_000,
      ),
    ).toMatchObject({
      status: 'matched',
      matchedBy: 'qr',
      worker: { workerId: 'W001' },
    });

    expect(
      resolveSiteLeadWorkerScan(
        'BADGE-W001',
        candidates,
        APP_CONFIG.CURRENT_SITE_ID,
        now,
      ),
    ).toMatchObject({
      status: 'matched',
      matchedBy: 'badge',
      worker: { workerId: 'W001' },
    });

    const expiredQr = JSON.stringify(
      createQrPassPayload('W001', APP_CONFIG.CURRENT_SITE_ID, now - 60_000, 30_000),
    );
    expect(
      resolveSiteLeadWorkerScan(
        expiredQr,
        candidates,
        APP_CONFIG.CURRENT_SITE_ID,
        now,
      ),
    ).toMatchObject({
      status: 'error',
      code: 'EXPIRED_PASS',
    });

    expect(
      resolveSiteLeadWorkerScan(
        'BADGE-W003',
        candidates,
        APP_CONFIG.CURRENT_SITE_ID,
        now,
      ),
    ).toMatchObject({
      status: 'error',
      code: 'WRONG_SITE',
    });

    expect(
      resolveSiteLeadWorkerScan(
        'BADGE-W999',
        candidates,
        APP_CONFIG.CURRENT_SITE_ID,
        now,
      ),
    ).toMatchObject({
      status: 'error',
      code: 'NOT_FOUND',
    });

    expect(
      resolveSiteLeadWorkerScan(
        '{malformed',
        candidates,
        APP_CONFIG.CURRENT_SITE_ID,
        now,
      ),
    ).toMatchObject({
      status: 'error',
      code: 'INVALID_SCAN',
    });
  });

  test('executes explicit check-in/check-out, prevents conflicting duplicates, supports override, and retries offline queue', async () => {
    const worker: SiteLeadWorkerCandidate = {
      workerId: 'W001',
      badgeId: 'BADGE-W001',
      name: 'Alex Perera',
      siteId: APP_CONFIG.CURRENT_SITE_ID,
      attendanceStatus: 'UNKNOWN',
      lastEventAt: null,
    };

    const checkInResult = await executeSiteLeadTransition({
      worker,
      action: 'CHECK_IN',
      gateId: SITE_LEAD_DEFAULT_GATE_ID,
      isOnline: true,
      now: 100_000,
    });
    expect(checkInResult).toMatchObject({
      status: 'recorded',
      syncStatus: 'SYNCED',
      overridden: false,
      entry: { workerId: 'W001', action: 'CHECK_IN' },
    });
    expect(useGateStore.getState().attendanceByWorker.W001).toBe('CHECKED_IN');

    // Duplicate CHECK_IN when already IN returns conflict.
    const conflictResult = await executeSiteLeadTransition({
      worker: { ...worker, attendanceStatus: 'IN' },
      action: 'CHECK_IN',
      isOnline: true,
      now: 105_000,
    });
    expect(conflictResult).toMatchObject({
      status: 'conflict',
      conflict: { code: 'CONFLICT_ALREADY_IN', requestedAction: 'CHECK_IN' },
    });

    // Override records explicit CHECK_IN cleanly.
    const overrideResult = await executeSiteLeadTransition({
      worker: { ...worker, attendanceStatus: 'IN' },
      action: 'CHECK_IN',
      isOnline: true,
      allowOverride: true,
      now: 110_000,
    });
    expect(overrideResult).toMatchObject({
      status: 'recorded',
      overridden: true,
      entry: { workerId: 'W001', action: 'CHECK_IN' },
    });

    // Offline CHECK_OUT queues locally and retries when back online.
    const offlineOutResult = await executeSiteLeadTransition({
      worker: { ...worker, attendanceStatus: 'IN' },
      action: 'CHECK_OUT',
      isOnline: false,
      now: 120_000,
    });
    expect(offlineOutResult).toMatchObject({
      status: 'recorded',
      syncStatus: 'QUEUED_OFFLINE',
      entry: { workerId: 'W001', action: 'CHECK_OUT' },
    });
    expect(useSiteLeadStore.getState().queuedActions).toHaveLength(1);

    // Duplicate CHECK_OUT when already OUT returns conflict.
    const outConflict = await executeSiteLeadTransition({
      worker: { ...worker, attendanceStatus: 'OUT' },
      action: 'CHECK_OUT',
      isOnline: true,
      now: 125_000,
    });
    expect(outConflict).toMatchObject({
      status: 'conflict',
      conflict: { code: 'CONFLICT_ALREADY_OUT', requestedAction: 'CHECK_OUT' },
    });

    // Retry while offline fails cleanly without dropping queued items.
    const offlineRetry = await retrySiteLeadQueue(false);
    expect(offlineRetry.remainingCount).toBe(1);
    expect(offlineRetry.error).toBeTruthy();

    // Retry when online flushes queue.
    const onlineRetry = await retrySiteLeadQueue(true);
    expect(onlineRetry).toEqual({
      syncedCount: 1,
      remainingCount: 0,
      error: null,
    });
    expect(useSiteLeadStore.getState().queuedActions).toHaveLength(0);
  });

  test('queues locally when network sync fails during online check-in', async () => {
    mockShareAttendanceEntry.mockRejectedValueOnce(new Error('Broker offline'));
    const worker: SiteLeadWorkerCandidate = {
      workerId: 'W002',
      badgeId: 'BADGE-W002',
      name: 'Maya Silva',
      siteId: APP_CONFIG.CURRENT_SITE_ID,
      attendanceStatus: 'UNKNOWN',
      lastEventAt: null,
    };

    const result = await executeSiteLeadTransition({
      worker,
      action: 'CHECK_IN',
      isOnline: true,
      now: 200_000,
    });
    expect(result).toMatchObject({
      status: 'recorded',
      syncStatus: 'QUEUED_OFFLINE',
    });
    expect(useSiteLeadStore.getState().queuedActions).toHaveLength(1);
    expect(useSiteLeadStore.getState().lastSyncError).toBe('Broker offline');
  });
});

describe('SiteLeadModeScreen', () => {
  beforeEach(async () => {
    await resetDatabaseForTests();
    await ensureDatabaseSeeded();
    mockWindow.width = 1024;
    mockWindow.height = 768;
    mockCameraStatus = 'granted';
    setOnline(true);
    mockShareAttendanceEntry.mockReset();
    mockShareAttendanceEntry.mockResolvedValue(undefined);
    useGateStore.setState({
      attendanceByWorker: {},
      activityLog: [],
      usedPasses: {},
      hasHydrated: true,
      storageError: null,
    });
    useSiteLeadStore.getState().resetSiteLeadQueue();
  });

  test('scans a worker QR, checks them in, blocks duplicate check-in with override, and checks them out', async () => {
    render(<SiteLeadModeScreen />);

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Scan demo QR for Alex Perera' }),
      ).toBeTruthy();
    });

    fireEvent.press(
      screen.getByRole('button', { name: 'Scan demo QR for Alex Perera' }),
    );

    const selectedCard = () =>
      within(screen.getByTestId('site-lead-selected-worker'));
    expect(selectedCard().getByText('Alex Perera')).toBeTruthy();
    expect(selectedCard().getByText('W001 · BADGE-W001')).toBeTruthy();
    expect(screen.getByTestId('site-lead-worker-status').props.children).toBe(
      'Unknown',
    );

    // Explicit Check In updates status to In.
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Check In' }));
    });
    await waitFor(() => {
      expect(screen.getByTestId('site-lead-worker-status').props.children).toBe(
        'In',
      );
    });
    expect(screen.getByTestId('site-lead-action-feedback')).toBeTruthy();

    // Tapping Check In again opens the duplicate conflict card.
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Check In' }));
    });
    expect(screen.getByTestId('site-lead-conflict-card')).toBeTruthy();
    expect(screen.getByText('Worker already checked in')).toBeTruthy();

    // Confirm Override records explicit check-in and closes conflict card.
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Confirm Override' }));
    });
    await waitFor(() => {
      expect(screen.queryByTestId('site-lead-conflict-card')).toBeNull();
    });
    expect(useGateStore.getState().activityLog).toHaveLength(2);

    // Explicit Check Out transitions status to Out.
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Check Out' }));
    });
    await waitFor(() => {
      expect(screen.getByTestId('site-lead-worker-status').props.children).toBe(
        'Out',
      );
    });

    // Tapping Check Out again triggers already-checked-out conflict.
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Check Out' }));
    });
    expect(screen.getByText('Worker already checked out')).toBeTruthy();
  });

  test('supports badge scan, text search by name/badge, empty state, and invalid scan feedback', async () => {
    render(<SiteLeadModeScreen />);

    await waitFor(() => {
      expect(screen.getByTestId('site-lead-search-input')).toBeTruthy();
      expect(
        screen.getByRole('button', { name: /Select Priya Nair/u }),
      ).toBeTruthy();
    });

    // Search by badge ID.
    fireEvent.changeText(
      screen.getByTestId('site-lead-search-input'),
      'BADGE-W004',
    );
    expect(
      screen.getByRole('button', { name: /Select Priya Nair/u }),
    ).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: /Select Alex Perera/u }),
    ).toBeNull();

    // Select search match.
    fireEvent.press(screen.getByRole('button', { name: /Select Priya Nair/u }));
    expect(
      within(screen.getByTestId('site-lead-selected-worker')).getByText(
        'Priya Nair',
      ),
    ).toBeTruthy();

    // Non-matching search shows empty state with 1-tap clear.
    fireEvent.changeText(
      screen.getByTestId('site-lead-search-input'),
      'ZZZ-NO-MATCH',
    );
    expect(screen.getByTestId('site-lead-search-empty')).toBeTruthy();
    expect(screen.getByText('No matching workers found')).toBeTruthy();

    fireEvent.press(
      within(screen.getByTestId('site-lead-search-empty')).getByRole('button', {
        name: 'Clear search',
      }),
    );
    expect(
      screen.getByRole('button', { name: /Select Alex Perera/u }),
    ).toBeTruthy();

    // Invalid scan shows inline error card with Try Again dismissal.
    fireEvent.press(
      screen.getByRole('button', { name: 'Simulate invalid worker scan' }),
    );
    expect(screen.getByTestId('site-lead-scan-error')).toBeTruthy();
    expect(screen.getByText('Scan not recognised')).toBeTruthy();

    fireEvent.press(screen.getByRole('button', { name: 'Try Again' }));
    expect(screen.queryByTestId('site-lead-scan-error')).toBeNull();
  });

  test('shows camera permission fallback, queues actions offline, and retries sync on phone layout', async () => {
    mockWindow.width = 390;
    mockWindow.height = 844;
    mockCameraStatus = 'denied';
    setOnline(false);
    const onBack = jest.fn();

    render(<SiteLeadModeScreen onBack={onBack} />);

    await waitFor(() => {
      expect(screen.getByTestId('camera-permission-denied')).toBeTruthy();
      expect(
        screen.getByRole('button', { name: /Select Maya Silva/u }),
      ).toBeTruthy();
    });

    // Back button works on phone layout.
    fireEvent.press(
      screen.getByRole('button', { name: 'Back to Gate Scanner' }),
    );
    expect(onBack).toHaveBeenCalledTimes(1);

    // Offline Check In queues locally and shows Retry Sync banner.
    fireEvent.press(screen.getByRole('button', { name: /Select Maya Silva/u }));
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Check In' }));
    });
    await waitFor(() => {
      expect(useSiteLeadStore.getState().queuedActions).toHaveLength(1);
    });
    expect(screen.getByTestId('site-lead-queue-banner')).toBeTruthy();

    // Retry while online clears the queued action.
    await act(async () => {
      setOnline(true);
    });
    await waitFor(() => {
      expect(useSiteLeadStore.getState().queuedActions).toHaveLength(0);
    });
  });
});
