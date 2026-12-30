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
} from '@testing-library/react-native';
import {
  KioskOrientationAdapter,
  registerKioskOrientationAdapter,
} from '../src/api/services/kiosk-orientation-service';
import {
  executeVisitorSignOut,
  resolveQuickSignOutManual,
  resolveQuickSignOutScan,
  syncPendingVisitorSignOuts,
} from '../src/api/services/visitor-sign-out-service';
import { VisitorSignOutFlow } from '../src/components/visitor-sign-out-flow';
import { useTabletLandscapeLock } from '../src/hooks/use-tablet-landscape-lock';
import { useTabletLayout } from '../src/hooks/use-tablet-layout';
import {
  checkInVisitor,
  createVisitorBadgeQr,
} from '../src/services/visitor-service';
import { useVisitorStore } from '../src/store/use-visitor-store';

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
    addEventListener: jest.fn(() => jest.fn()),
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
}

describe('visitor-sign-out-service (decoupled validation, offline queue, and sync)', () => {
  beforeEach(() => {
    useVisitorStore.getState().resetVisitors();
  });

  test('validates QR scans (VIS- and BK-) and handles invalid, not-found, and already-signed-out states', () => {
    const booking = useVisitorStore.getState().bookings[0]; // BK-1001
    const activeVisit = checkInVisitor(booking, 10_000);

    expect(resolveQuickSignOutScan('{bad json')).toMatchObject({
      status: 'error',
      code: 'INVALID_FORMAT',
    });

    expect(resolveQuickSignOutScan('VIS-UNKNOWN')).toMatchObject({
      status: 'error',
      code: 'NOT_FOUND',
    });

    expect(
      resolveQuickSignOutScan(createVisitorBadgeQr(activeVisit)),
    ).toEqual({
      status: 'found',
      visit: activeVisit,
      matchedBy: 'qr',
    });

    expect(
      resolveQuickSignOutManual('bk-1001'),
    ).toEqual({
      status: 'found',
      visit: activeVisit,
      matchedBy: 'manual',
    });

    expect(resolveQuickSignOutManual('VIS-12')).toMatchObject({
      status: 'error',
      code: 'INVALID_FORMAT',
    });

    executeVisitorSignOut(activeVisit, { isOnline: true, now: 20_000 });
    expect(resolveQuickSignOutManual(activeVisit.passId)).toMatchObject({
      status: 'error',
      code: 'ALREADY_SIGNED_OUT',
    });
  });

  test('queues sign-out locally when offline and flushes to SYNCED when online', () => {
    const booking = useVisitorStore.getState().bookings[1]; // BK-1002
    const activeVisit = checkInVisitor(booking, 15_000);

    const offlineResult = executeVisitorSignOut(activeVisit, {
      isOnline: false,
      now: 25_000,
    });

    expect(offlineResult.syncStatus).toBe('PENDING_SYNC');
    expect(offlineResult.visit).toMatchObject({
      status: 'SIGNED_OUT',
      signedOutAt: 25_000,
      signOutSyncStatus: 'PENDING_SYNC',
    });
    expect(offlineResult.queuedRecord).toMatchObject({
      passId: activeVisit.passId,
      bookingCode: 'BK-1002',
    });
    expect(useVisitorStore.getState().pendingSignOuts).toHaveLength(1);

    const syncedCount = syncPendingVisitorSignOuts();
    expect(syncedCount).toBe(1);
    expect(useVisitorStore.getState().pendingSignOuts).toHaveLength(0);
    expect(useVisitorStore.getState().visits[0].signOutSyncStatus).toBe(
      'SYNCED',
    );
  });
});

describe('tablet layout metrics & orientation lock hook', () => {
  const lockLandscape = jest.fn();
  const unlockAllOrientations = jest.fn();

  const mockAdapter: KioskOrientationAdapter = {
    isNativeBacked: true,
    lockLandscape,
    unlockAllOrientations,
  };

  beforeEach(() => {
    lockLandscape.mockClear();
    unlockAllOrientations.mockClear();
    registerKioskOrientationAdapter(mockAdapter);
  });

  afterEach(() => {
    registerKioskOrientationAdapter(null);
  });

  function Probe() {
    const layout = useTabletLayout();
    const lock = useTabletLandscapeLock(true);
    return (
      <>
        <React.Fragment />
        {JSON.stringify({
          isTablet: layout.isTablet,
          isTabletLandscape: layout.isTabletLandscape,
          columns: layout.columns,
          minTouchTarget: layout.minTouchTarget,
          isLockedToLandscape: lock.isLockedToLandscape,
        })}
      </>
    );
  }

  test('locks landscape on tablet and unlocks on unmount; stays unlocked on phone', async () => {
    mockWindow.width = 1024;
    mockWindow.height = 768;
    const tabletView = await render(<Probe />);
    expect(lockLandscape).toHaveBeenCalledTimes(1);
    expect(unlockAllOrientations).not.toHaveBeenCalled();

    tabletView.unmount();
    expect(unlockAllOrientations).toHaveBeenCalledTimes(1);

    lockLandscape.mockClear();
    unlockAllOrientations.mockClear();

    mockWindow.width = 390;
    mockWindow.height = 844;
    const phoneView = await render(<Probe />);
    expect(lockLandscape).not.toHaveBeenCalled();
    phoneView.unmount();
    expect(unlockAllOrientations).not.toHaveBeenCalled();
  });
});

describe('VisitorSignOutFlow offline queue, error recovery, camera denial, and 5s auto-reset', () => {
  const onExit = jest.fn();

  beforeEach(() => {
    onExit.mockClear();
    mockCameraStatus = 'granted';
    mockRequestCameraPermission.mockClear();
    setOnline(true);
    useVisitorStore.getState().resetVisitors();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('tablet two-column layout: QR scan -> live visitor summary -> offline Confirm Sign-Out -> Visit Closed with 5s auto-reset', async () => {
    jest.useFakeTimers();
    mockWindow.width = 1024;
    mockWindow.height = 768;
    setOnline(false);

    const activeVisit = checkInVisitor(useVisitorStore.getState().bookings[0]); // BK-1001
    await render(<VisitorSignOutFlow onExit={onExit} />);

    // Two-column split renders on tablet
    expect(screen.getByTestId('signout-tablet-split')).toBeTruthy();

    // Scan QR -> concise visitor summary appears in right panel
    await fireEvent.press(
      screen.getByRole('button', { name: `Scan active QR ${activeVisit.passId}` }),
    );
    expect(screen.getByTestId('signout-visitor-summary')).toBeTruthy();
    expect(screen.getByText('Maya Silva')).toBeTruthy();
    expect(screen.getByText('SITE-1 · Reception & Check-In')).toBeTruthy();

    // Confirm Sign-Out while offline -> queued locally, shows Visit Closed + countdown
    await fireEvent.press(
      screen.getByRole('button', { name: 'Confirm Sign-Out' }),
    );
    expect(screen.getByRole('header', { name: 'Visit Closed' })).toBeTruthy();
    expect(screen.getByTestId('signout-offline-queued')).toBeTruthy();
    expect(useVisitorStore.getState().pendingSignOuts).toHaveLength(1);
    expect(
      screen.getByText('Returning to kiosk home in 5 seconds'),
    ).toBeTruthy();

    act(() => {
      jest.advanceTimersByTime(5_000);
    });
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  test('shows graceful camera-denied fallback and 1-tap error retry on invalid/missing lookup', async () => {
    mockWindow.width = 390;
    mockWindow.height = 844;
    mockCameraStatus = 'denied';

    await render(<VisitorSignOutFlow onExit={onExit} />);

    expect(screen.getByTestId('camera-permission-denied')).toBeTruthy();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Enter ID manually' }),
    );

    await fireEvent.changeText(
      screen.getByLabelText('Pass ID or mobile number'),
      'VIS-MISSING',
    );
    await fireEvent.press(
      screen.getByRole('button', { name: 'Find My Visit' }),
    );
    expect(screen.getByTestId('signout-error-card')).toBeTruthy();
    expect(screen.getByText('Active Visit Not Found')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Try Again' }));
    expect(screen.queryByTestId('signout-error-card')).toBeNull();
  });
});
