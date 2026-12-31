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
import { apiClient } from '../src/api/mocks/mock-api';
import {
  buildSiteLeadCandidates,
  executeSiteLeadTransition,
  formatWorkerBadgeId,
  querySiteLeadWorkers,
  resolveSiteLeadWorkerScan,
  retrySiteLeadQueue,
  searchSiteLeadWorkers,
  SITE_LEAD_DEFAULT_GATE_ID,
  submitSiteLeadAttendanceApi,
} from '../src/api/services/site-lead-attendance-service';
import { APP_CONFIG } from '../src/constants/config';
import { ensureDatabaseSeeded, resetDatabaseForTests } from '../src/db';
import { SiteLeadModeScreen } from '../src/screens/site-lead-mode-screen';
import { useGateStore } from '../src/store/use-gate-store';
import { useNotificationStore } from '../src/store/use-notification-store';
import { useSiteLeadStore } from '../src/store/use-site-lead-store';
import {
  SiteLeadAttendanceApiResponse,
  SiteLeadWorkerCandidate,
  SiteLeadWorkerSearchAdapter,
} from '../src/types/site-lead';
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

function buildMockApiResponse(
  workerId: string,
  action: 'CHECK_IN' | 'CHECK_OUT',
): { data: SiteLeadAttendanceApiResponse } {
  return {
    data: {
      entryId: `entry-${workerId}`,
      workerId,
      action,
      gateId: SITE_LEAD_DEFAULT_GATE_ID,
      recordedAt: Date.now(),
      status: 'RECORDED',
    },
  };
}

describe('site-lead-attendance-service', () => {
  beforeEach(async () => {
    await resetDatabaseForTests();
    await ensureDatabaseSeeded();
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
    useNotificationStore.getState().clearAllNotifications();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('maps worker statuses, roles, and supports paginated search by name, ID, badge, and role', () => {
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

    expect(
      candidates.map(c => [c.workerId, c.badgeId, c.role, c.attendanceStatus]),
    ).toEqual([
      ['W001', 'BADGE-W001', 'Field Engineer', 'IN'],
      ['W002', 'BADGE-W002', 'Safety Officer', 'OUT'],
      ['W004', 'BADGE-W004', 'Structural Technician', 'UNKNOWN'],
    ]);

    expect(searchSiteLeadWorkers(candidates, 'safety officer')[0].workerId).toBe(
      'W002',
    );
    expect(searchSiteLeadWorkers(candidates, 'badge-w001')[0].workerId).toBe(
      'W001',
    );
    expect(searchSiteLeadWorkers(candidates, 'nonexistent')).toHaveLength(0);

    const page1 = querySiteLeadWorkers(candidates, {
      query: '',
      page: 1,
      pageSize: 2,
    });
    expect(page1.items).toHaveLength(2);
    expect(page1.total).toBe(3);
    expect(page1.hasMore).toBe(true);

    const page2 = querySiteLeadWorkers(candidates, {
      query: '',
      page: 2,
      pageSize: 2,
    });
    expect(page2.items).toHaveLength(3);
    expect(page2.hasMore).toBe(false);
  });

  test('resolves QR pass and manual badge/ID lookups and reports invalid, expired, wrong-site, and not-found errors', () => {
    const candidates: SiteLeadWorkerCandidate[] = [
      {
        workerId: 'W001',
        badgeId: formatWorkerBadgeId('W001'),
        name: 'Alex Perera',
        role: 'Field Engineer',
        siteId: APP_CONFIG.CURRENT_SITE_ID,
        attendanceStatus: 'UNKNOWN',
        lastEventAt: null,
      },
      {
        workerId: 'W003',
        badgeId: formatWorkerBadgeId('W003'),
        name: 'Liam Fernando',
        role: 'Site Coordinator',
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
      worker: { workerId: 'W001', role: 'Field Engineer' },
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

    expect(
      resolveSiteLeadWorkerScan(
        'w001',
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
      createQrPassPayload(
        'W001',
        APP_CONFIG.CURRENT_SITE_ID,
        now - 60_000,
        30_000,
      ),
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

  test('submits attendance through the Axios mock API endpoint', async () => {
    const response = await submitSiteLeadAttendanceApi({
      entryId: 'entry-1',
      workerId: 'W001',
      workerName: 'Alex Perera',
      siteId: APP_CONFIG.CURRENT_SITE_ID,
      gateId: SITE_LEAD_DEFAULT_GATE_ID,
      action: 'CHECK_IN',
      timestamp: 100_000,
      overridden: false,
    });

    expect(response).toEqual({
      entryId: 'entry-1',
      workerId: 'W001',
      action: 'CHECK_IN',
      gateId: SITE_LEAD_DEFAULT_GATE_ID,
      recordedAt: 100_000,
      status: 'RECORDED',
    });
  });

  test('executes explicit check-in/out, blocks duplicates with override, and queues/retries offline actions', async () => {
    const postSpy = jest
      .spyOn(apiClient, 'post')
      .mockImplementation(async (_url, payload) => {
        const body = payload as {
          workerId: string;
          action: 'CHECK_IN' | 'CHECK_OUT';
        };
        return buildMockApiResponse(body.workerId, body.action);
      });

    const worker: SiteLeadWorkerCandidate = {
      workerId: 'W001',
      badgeId: 'BADGE-W001',
      name: 'Alex Perera',
      role: 'Field Engineer',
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
    expect(postSpy).toHaveBeenCalledTimes(1);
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

    // Confirmed override records explicit CHECK_IN cleanly.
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

    // Offline CHECK_OUT queues locally and skips online API call.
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

    // Retry while offline retains queued actions.
    const offlineRetry = await retrySiteLeadQueue(false);
    expect(offlineRetry.remainingCount).toBe(1);
    expect(offlineRetry.error).toBeTruthy();

    // Retry when online flushes via Axios + MQTT.
    const onlineRetry = await retrySiteLeadQueue(true);
    expect(onlineRetry).toEqual({
      syncedCount: 1,
      remainingCount: 0,
      error: null,
    });
    expect(useSiteLeadStore.getState().queuedActions).toHaveLength(0);
  });

  test('falls back to offline queue when API submission fails while online', async () => {
    jest
      .spyOn(apiClient, 'post')
      .mockRejectedValueOnce(new Error('Service temporarily unavailable'));

    const worker: SiteLeadWorkerCandidate = {
      workerId: 'W002',
      badgeId: 'BADGE-W002',
      name: 'Maya Silva',
      role: 'Safety Officer',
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
    expect(useSiteLeadStore.getState().lastSyncError).toBe(
      'Service temporarily unavailable',
    );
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
    useNotificationStore.getState().clearAllNotifications();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('renders tablet landscape layout, displays worker role/status/timestamp, prevents double-tap duplicates, and handles check-in/out conflicts', async () => {
    let resolveFirstPost:
      | ((value: { data: SiteLeadAttendanceApiResponse }) => void)
      | null = null;
    const postSpy = jest
      .spyOn(apiClient, 'post')
      .mockImplementationOnce(
        () =>
          new Promise(resolve => {
            resolveFirstPost = resolve;
          }),
      )
      .mockImplementation(async (_url, payload) => {
        const body = payload as {
          workerId: string;
          action: 'CHECK_IN' | 'CHECK_OUT';
        };
        return buildMockApiResponse(body.workerId, body.action);
      });

    render(<SiteLeadModeScreen />);

    expect(screen.getByTestId('site-lead-tablet-grid')).toBeTruthy();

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
    expect(screen.getByTestId('site-lead-worker-role').props.children).toBe(
      'Field Engineer',
    );
    expect(screen.getByTestId('site-lead-worker-status').props.children).toBe(
      'Not Checked In',
    );
    expect(
      screen.getByTestId('site-lead-worker-last-timestamp').props.children,
    ).toBe('No activity recorded');

    // Double-tap Check In rapidly while request is in flight: only one submission runs.
    const checkInButton = screen.getByRole('button', { name: 'Check In' });
    act(() => {
      fireEvent.press(checkInButton);
      fireEvent.press(checkInButton);
    });
    expect(postSpy).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveFirstPost?.(buildMockApiResponse('W001', 'CHECK_IN'));
    });

    await waitFor(() => {
      expect(screen.getByTestId('site-lead-worker-status').props.children).toBe(
        'Checked In',
      );
    });
    expect(screen.getByTestId('site-lead-status-hint')).toBeTruthy();
    expect(screen.getByTestId('site-lead-action-feedback')).toBeTruthy();
    expect(useGateStore.getState().activityLog).toHaveLength(1);

    // Tapping Check In again shows already-checked-in conflict warning with override.
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Check In' }));
    });
    expect(screen.getByTestId('site-lead-conflict-card')).toBeTruthy();
    expect(screen.getByText('Worker already checked in')).toBeTruthy();

    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Confirm Override' }));
    });
    await waitFor(() => {
      expect(screen.queryByTestId('site-lead-conflict-card')).toBeNull();
    });
    expect(useGateStore.getState().activityLog).toHaveLength(2);

    // Explicit Check Out transitions worker to Checked Out.
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Check Out' }));
    });
    await waitFor(() => {
      expect(screen.getByTestId('site-lead-worker-status').props.children).toBe(
        'Checked Out',
      );
    });

    // Tapping Check Out again opens already-checked-out conflict.
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Check Out' }));
    });
    expect(screen.getByText('Worker already checked out')).toBeTruthy();
  });

  test('supports manual ID lookup, worker-not-found error, paginated search, and empty search recovery', async () => {
    render(<SiteLeadModeScreen pageSize={2} />);

    await waitFor(() => {
      expect(screen.getByTestId('site-lead-manual-id-input')).toBeTruthy();
      expect(
        screen.getByRole('button', { name: 'Load more workers' }),
      ).toBeTruthy();
    });

    // Manual ID fallback: unknown worker shows clear Worker not found error.
    fireEvent.changeText(
      screen.getByTestId('site-lead-manual-id-input'),
      'W999',
    );
    fireEvent.press(screen.getByRole('button', { name: 'Look up worker by ID' }));
    expect(screen.getByTestId('site-lead-scan-error')).toBeTruthy();
    expect(screen.getByText(/Worker not found for "W999"/u)).toBeTruthy();

    // Manual ID fallback: valid worker ID selects worker and clears error.
    fireEvent.changeText(
      screen.getByTestId('site-lead-manual-id-input'),
      'BADGE-W004',
    );
    fireEvent.press(screen.getByRole('button', { name: 'Look up worker by ID' }));
    expect(screen.queryByTestId('site-lead-scan-error')).toBeNull();
    expect(
      within(screen.getByTestId('site-lead-selected-worker')).getByText(
        'Priya Nair',
      ),
    ).toBeTruthy();
    expect(screen.getByTestId('site-lead-worker-role').props.children).toBe(
      'Structural Technician',
    );

    // Pagination loads more workers (page 1 = 2 items -> page 2 = 4 items).
    expect(
      screen.getAllByRole('button', { name: /^Select /u }),
    ).toHaveLength(2);
    fireEvent.press(screen.getByRole('button', { name: 'Load more workers' }));
    expect(
      screen.getAllByRole('button', { name: /^Select /u }),
    ).toHaveLength(4);
    expect(
      screen.getByRole('button', { name: /Select Kavindi Dias/u }),
    ).toBeTruthy();

    // Empty search shows empty state with 1-tap clear (after 250ms debounce).
    fireEvent.changeText(
      screen.getByTestId('site-lead-search-input'),
      'ZZZ-NO-MATCH',
    );
    await waitFor(() => {
      expect(screen.getByTestId('site-lead-search-empty')).toBeTruthy();
      expect(screen.getByText('No matching workers found')).toBeTruthy();
    });

    fireEvent.press(
      within(screen.getByTestId('site-lead-search-empty')).getByRole('button', {
        name: 'Clear search',
      }),
    );
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Select Alex Perera/u }),
      ).toBeTruthy();
    });
  });

  test('supports pluggable W3-05 search adapter error and retry recovery', async () => {
    const adapter: jest.MockedFunction<SiteLeadWorkerSearchAdapter> = jest
      .fn()
      .mockRejectedValueOnce(new Error('Search service unavailable'))
      .mockResolvedValueOnce({
        items: [
          {
            workerId: 'W001',
            badgeId: 'BADGE-W001',
            name: 'Alex Perera',
            role: 'Field Engineer',
            siteId: APP_CONFIG.CURRENT_SITE_ID,
            attendanceStatus: 'UNKNOWN',
            lastEventAt: null,
          },
        ],
        total: 1,
        page: 1,
        pageSize: 20,
        hasMore: false,
      });

    render(<SiteLeadModeScreen searchAdapter={adapter} />);

    await waitFor(() => {
      expect(screen.getByTestId('site-lead-search-error')).toBeTruthy();
      expect(screen.getByText('Search service unavailable')).toBeTruthy();
    });

    fireEvent.press(screen.getByRole('button', { name: 'Retry Search' }));

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Select Alex Perera/u }),
      ).toBeTruthy();
    });
  });

  test('shows camera permission fallback, queues actions offline, and syncs on reconnect in phone layout', async () => {
    jest
      .spyOn(apiClient, 'post')
      .mockImplementation(async (_url, payload) => {
        const body = payload as {
          workerId: string;
          action: 'CHECK_IN' | 'CHECK_OUT';
        };
        return buildMockApiResponse(body.workerId, body.action);
      });

    mockWindow.width = 390;
    mockWindow.height = 844;
    mockCameraStatus = 'denied';
    setOnline(false);
    const onBack = jest.fn();

    render(<SiteLeadModeScreen onBack={onBack} />);

    expect(screen.getByTestId('site-lead-phone-stack')).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByTestId('camera-permission-denied')).toBeTruthy();
      expect(
        screen.getByRole('button', { name: /Select Maya Silva/u }),
      ).toBeTruthy();
    });

    fireEvent.press(
      screen.getByRole('button', { name: 'Back to Gate Scanner' }),
    );
    expect(onBack).toHaveBeenCalledTimes(1);

    fireEvent.press(screen.getByRole('button', { name: /Select Maya Silva/u }));
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Check In' }));
    });
    await waitFor(() => {
      expect(useSiteLeadStore.getState().queuedActions).toHaveLength(1);
    });
    expect(screen.getByTestId('site-lead-queue-banner')).toBeTruthy();

    await act(async () => {
      setOnline(true);
    });
    await waitFor(() => {
      expect(useSiteLeadStore.getState().queuedActions).toHaveLength(0);
    });
  });

  test('surfaces instant 2-character search preview, populates worker summary, and dispatches attendance notification', async () => {
    jest
      .spyOn(apiClient, 'post')
      .mockImplementation(async (_url, payload) => {
        const body = payload as {
          workerId: string;
          action: 'CHECK_IN' | 'CHECK_OUT';
        };
        return buildMockApiResponse(body.workerId, body.action);
      });

    render(<SiteLeadModeScreen searchDebounceMs={0} />);

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Select Alex Perera/u }),
      ).toBeTruthy();
    });
    // Row index numbers (#1, #2, ...) are removed so avatars align cleanly on the left.
    expect(screen.queryByText('#1')).toBeNull();

    // 1 character shows helper prompt without opening instant preview; inline X clears input.
    fireEvent.changeText(screen.getByTestId('site-lead-search-input'), 'p');
    expect(
      screen.getByText('Type at least 2 characters for instant worker matches.'),
    ).toBeTruthy();
    expect(screen.queryByTestId('site-lead-search-preview')).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Clear search' }));
    expect(screen.getByTestId('site-lead-search-input').props.value).toBe('');

    // 2 characters surfaces instant quick-pick matches with avatar + status pill.
    fireEvent.changeText(screen.getByTestId('site-lead-search-input'), 'pr');
    await waitFor(() => {
      expect(screen.getByTestId('site-lead-search-preview')).toBeTruthy();
    });

    fireEvent.press(
      within(screen.getByTestId('site-lead-search-preview')).getByRole(
        'button',
        { name: /Quick pick Priya Nair/u },
      ),
    );

    const selected = within(screen.getByTestId('site-lead-selected-worker'));
    expect(selected.getByText('Priya Nair')).toBeTruthy();
    expect(
      screen.getByTestId('site-lead-worker-sync-badge').props.children,
    ).toBe('Synced');
    // Icon-only close button replaces text "Clear" on summary header.
    expect(
      screen.getByRole('button', { name: 'Clear selected worker' }),
    ).toBeTruthy();
    expect(selected.queryByText('Clear')).toBeNull();

    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Check In' }));
    });
    await waitFor(() => {
      expect(screen.getByTestId('site-lead-worker-status').props.children).toBe(
        'Checked In',
      );
    });

    const notifications = useNotificationStore.getState().notifications;
    expect(notifications[0]).toMatchObject({
      workerId: 'W004',
      title: 'Checked In',
      action: 'CHECK_IN',
      read: false,
    });
  });
});
