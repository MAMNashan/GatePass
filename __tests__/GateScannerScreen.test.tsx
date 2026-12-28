import React from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { issueWorkerEvacuationQrToken } from '../src/api/services/evacuation-qr-service';
import { APP_CONFIG, MQTT_TOPICS } from '../src/constants/config';
import {
  ensureDatabaseSeeded,
  evacuationHistoryRepository,
  evacuationQrTokenRepository,
  resetDatabaseForTests,
} from '../src/db';
import { GateScannerScreen } from '../src/screens/gate-scanner-screen';
import {
  flushAlarmDatabaseWrites,
  useAlarmStore,
} from '../src/store/use-alarm-store';
import { useGateStore } from '../src/store/use-gate-store';
import { formatTime } from '../src/utils/date-formatter';
import { createQrPassPayload } from '../src/utils/qr-validator';

const mockRequestPermission = jest.fn(async () => false);
let mockHasPermission = true;
let mockDevice: { id: string } | null = { id: 'back-camera' };
let capturedOnCodeScanned: ((codes: Array<{ value?: string }>) => void) | null =
  null;
let lastCameraProps: Record<string, unknown> = {};
let mockSystemPermissionStatus = 'not-determined';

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

jest.mock('mqtt', () => ({
  __esModule: true,
  default: { connect: jest.fn() },
}));

jest.mock('../src/components/bottom-sheet', () => {
  const ReactLib = require('react');
  const { Text, View } = require('react-native');

  return {
    BottomSheet: ({
      visible,
      title,
      children,
      testID,
    }: {
      visible: boolean;
      title?: string;
      children: React.ReactNode;
      testID?: string;
    }) =>
      visible
        ? ReactLib.createElement(
            View,
            { testID },
            title
              ? ReactLib.createElement(
                  Text,
                  { accessibilityRole: 'header' },
                  title,
                )
              : null,
            children,
          )
        : null,
  };
});

jest.mock('react-native-vision-camera', () => {
  const ReactLib = require('react');
  const { View } = require('react-native');

  const MockCamera = (props: Record<string, unknown>) => {
    lastCameraProps = props;
    return ReactLib.createElement(View, { testID: 'vision-camera' });
  };
  MockCamera.getCameraPermissionStatus = () => mockSystemPermissionStatus;

  return {
    Camera: MockCamera,
    useCameraDevice: () => mockDevice,
    useCameraPermission: () => ({
      hasPermission: mockHasPermission,
      requestPermission: mockRequestPermission,
    }),
    useCodeScanner: (config: {
      onCodeScanned: (codes: Array<{ value?: string }>) => void;
    }) => {
      capturedOnCodeScanned = config.onCodeScanned;
      return config;
    },
  };
});

describe('GateScannerScreen', () => {
  beforeEach(() => {
    mockHasPermission = true;
    mockDevice = { id: 'back-camera' };
    mockSystemPermissionStatus = 'not-determined';
    capturedOnCodeScanned = null;
    lastCameraProps = {};
    mockRequestPermission.mockReset();
    mockRequestPermission.mockResolvedValue(false);
    useGateStore.setState({
      attendanceByWorker: {},
      activityLog: [],
      usedPasses: {},
      hasHydrated: true,
      storageError: null,
    });
    useAlarmStore.getState().resetAlarms();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('requests camera access and moves to blocked guidance when permission is denied', async () => {
    mockHasPermission = false;
    await render(
      <GateScannerScreen isActiveTab onOpenActivityLog={jest.fn()} />,
    );

    expect(screen.getByText('Allow Camera Access to Scan Passes')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Enable Camera Access' }),
    ).toBeTruthy();

    await act(async () => {
      fireEvent.press(
        screen.getByRole('button', { name: 'Enable Camera Access' }),
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(mockRequestPermission).toHaveBeenCalledTimes(1);
      expect(
        screen.getByRole('button', { name: 'Open iPhone Settings' }),
      ).toBeTruthy();
    });
    expect(
      screen.getByText(/Open Settings and switch on Camera/u),
    ).toBeTruthy();
  });

  test('shows unavailable-camera guidance when permission is granted without a device', async () => {
    mockDevice = null;
    const onOpenActivityLog = jest.fn();
    await render(
      <GateScannerScreen isActiveTab onOpenActivityLog={onOpenActivityLog} />,
    );

    expect(screen.getByText('No Back Camera Found')).toBeTruthy();
    expect(screen.getByText(/Simulator has no camera/u)).toBeTruthy();
    expect(screen.queryByTestId('vision-camera')).toBeNull();
    expect(capturedOnCodeScanned).not.toBeNull();
  });

  test('activates the camera and records an allowed valid pass', async () => {
    await render(
      <GateScannerScreen isActiveTab onOpenActivityLog={jest.fn()} />,
    );

    expect(screen.getByTestId('vision-camera')).toBeTruthy();
    expect(lastCameraProps.isActive).toBe(true);

    const validPass = JSON.stringify(
      createQrPassPayload('W001', APP_CONFIG.CURRENT_SITE_ID),
    );
    await scanCode(validPass);

    expect(screen.getByText('ALLOWED')).toBeTruthy();
    expect(screen.getByText('Employee Checked In')).toBeTruthy();
    expect(useGateStore.getState().activityLog).toHaveLength(1);
    expect(useGateStore.getState().activityLog[0]).toMatchObject({
      workerId: 'W001',
      siteId: APP_CONFIG.CURRENT_SITE_ID,
      action: 'CHECK_IN',
      result: 'ALLOWED',
    });
  });

  test('displays denied feedback for a malformed QR code', async () => {
    await render(
      <GateScannerScreen isActiveTab onOpenActivityLog={jest.fn()} />,
    );

    await scanCode('INVALID-QR-STRING');

    expect(screen.getByText('DENIED')).toBeTruthy();
    expect(screen.getByText('Invalid QR format.')).toBeTruthy();
    expect(useGateStore.getState().activityLog).toHaveLength(0);
  });

  test('displays denied feedback for an expired QR code', async () => {
    await render(
      <GateScannerScreen isActiveTab onOpenActivityLog={jest.fn()} />,
    );
    const expiredPass = JSON.stringify(
      createQrPassPayload(
        'W001',
        APP_CONFIG.CURRENT_SITE_ID,
        Date.now() - 60_000,
        30_000,
      ),
    );

    await scanCode(expiredPass);

    expect(screen.getByText('DENIED')).toBeTruthy();
    expect(screen.getByText('QR code expired.')).toBeTruthy();
    expect(useGateStore.getState().activityLog).toHaveLength(0);
  });

  test('ignores a repeated camera callback while locked and denies a used pass on retry', async () => {
    await render(
      <GateScannerScreen isActiveTab onOpenActivityLog={jest.fn()} />,
    );
    const validPass = JSON.stringify(
      createQrPassPayload('W001', APP_CONFIG.CURRENT_SITE_ID),
    );
    const callback = getScannerCallback();

    await act(async () => {
      callback([{ value: validPass }]);
      callback([{ value: validPass }]);
    });
    expect(useGateStore.getState().activityLog).toHaveLength(1);
    expect(screen.getByText('ALLOWED')).toBeTruthy();

    await fireEvent.press(
      screen.getByRole('button', { name: 'Scan next pass' }),
    );
    await scanCode(validPass);
    expect(
      screen.getByText('Pass already used. Wait for the QR to refresh.'),
    ).toBeTruthy();
    expect(useGateStore.getState().activityLog).toHaveLength(1);
  });

  test('opens the Activity Log from the See all action', async () => {
    const onOpenActivityLog = jest.fn();
    await render(
      <GateScannerScreen isActiveTab onOpenActivityLog={onOpenActivityLog} />,
    );

    await fireEvent.press(screen.getByText('See all'));
    expect(onOpenActivityLog).toHaveBeenCalledTimes(1);
  });

  test('opens recent activity details when its row is selected', async () => {
    await render(
      <GateScannerScreen isActiveTab onOpenActivityLog={jest.fn()} />,
    );

    await act(async () => {
      useGateStore
        .getState()
        .recordAccessScan(
          createQrPassPayload('W002', APP_CONFIG.CURRENT_SITE_ID),
        );
    });
    expect(screen.queryByText('Pass verified at the gate')).toBeNull();
    await fireEvent.press(
      screen.getByRole('button', { name: 'View Maya Silva details' }),
    );
    expect(screen.getByText('Pass verified at the gate')).toBeTruthy();
  });

  test('renders Evacuation Scanner mode with live Marked as Safe list and End Evacuation confirmation', async () => {
    const onEndEvacuation = jest.fn(async () => undefined);
    const safeTimestamp = 1_797_855_000_000;

    await render(
      <GateScannerScreen
        isActiveTab
        onOpenActivityLog={jest.fn()}
        isEvacuationActive
        onEndEvacuation={onEndEvacuation}
      />,
    );

    expect(screen.getByText('Evacuation Scanner')).toBeTruthy();
    expect(screen.getByText('Evacuation active')).toBeTruthy();
    expect(screen.getByText('Evacuation in progress')).toBeTruthy();
    expect(screen.getByText('Marked as Safe')).toBeTruthy();
    expect(screen.getByText(`Live topic · ${MQTT_TOPICS.safe}`)).toBeTruthy();
    expect(screen.getByText('0 safe')).toBeTruthy();
    // Activity navigation link is hidden while locked in evacuation mode.
    expect(screen.queryByText('See all')).toBeNull();

    // Live MQTT safe report populates worker name, ID, and formatted timestamp.
    await act(async () => {
      useAlarmStore.getState().receiveSafeReport({
        workerId: 'W001',
        time: safeTimestamp,
      });
    });

    expect(screen.getByText('1 safe')).toBeTruthy();
    expect(screen.getByText('Alex Perera')).toBeTruthy();
    expect(
      screen.getByText(`W001 · ${formatTime(safeTimestamp)}`),
    ).toBeTruthy();

    // Tapping End Evacuation opens confirmation before calling onEndEvacuation.
    await fireEvent.press(
      screen.getByRole('button', { name: 'End Evacuation' }),
    );
    expect(screen.getByText('End Evacuation?')).toBeTruthy();
    expect(onEndEvacuation).not.toHaveBeenCalled();

    // Cancelling keeps evacuation active.
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(onEndEvacuation).not.toHaveBeenCalled();
    expect(screen.queryByText('End Evacuation?')).toBeNull();

    // Confirming End Evacuation invokes onEndEvacuation.
    await fireEvent.press(
      screen.getByRole('button', { name: 'End Evacuation' }),
    );
    await act(async () => {
      fireEvent.press(
        screen.getByRole('button', { name: 'Confirm end evacuation' }),
      );
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(onEndEvacuation).toHaveBeenCalledTimes(1);
  });

  test('verifies Evacuation QR scan against WatermelonDB, marks worker safe, and rejects replay', async () => {
    await resetDatabaseForTests();
    await ensureDatabaseSeeded();
    const now = 1_798_100_000_000;

    useAlarmStore.getState().receiveAlarm(
      { alarmId: 'EVAC-UI-01', message: 'Evacuate now', issuedAt: now },
      now,
    );
    const token = await issueWorkerEvacuationQrToken({
      alarmId: 'EVAC-UI-01',
      workerId: 'W002',
      issuedAt: now,
    });

    await render(
      <GateScannerScreen
        isActiveTab
        onOpenActivityLog={jest.fn()}
        isEvacuationActive
        onEndEvacuation={jest.fn()}
      />,
    );

    // First scan succeeds -> worker marked safe & token consumed in DB.
    await scanCode(token.payloadJson);
    await waitFor(() => {
      expect(screen.getByText('ALLOWED')).toBeTruthy();
      expect(screen.getByText('Marked Safe at Evacuation Point')).toBeTruthy();
      expect(screen.getByText('1 safe')).toBeTruthy();
    });
    await flushAlarmDatabaseWrites();

    const dbToken = await evacuationQrTokenRepository.findByToken(token.token);
    expect(dbToken?.status).toBe('consumed');

    const dbHistory = await evacuationHistoryRepository.findByAlarmId(
      'EVAC-UI-01',
    );
    expect(dbHistory?.safeWorkers[0]).toMatchObject({
      alarmId: 'EVAC-UI-01',
      workerId: 'W002',
      workerName: 'Maya Silva',
    });

    // Scanning the same Evacuation QR again is rejected as replay.
    await fireEvent.press(
      screen.getByRole('button', { name: 'Scan next pass' }),
    );
    await scanCode(token.payloadJson);
    await waitFor(() => {
      expect(screen.getByText('DENIED')).toBeTruthy();
      expect(
        screen.getByText(
          'Evacuation QR already used. Worker is already marked safe.',
        ),
      ).toBeTruthy();
    });
  });
});

async function scanCode(value: string): Promise<void> {
  const callback = getScannerCallback();
  await act(async () => {
    callback([{ value }]);
  });
}

function getScannerCallback(): (codes: Array<{ value?: string }>) => void {
  if (!capturedOnCodeScanned) {
    throw new Error('The camera code scanner has not mounted.');
  }
  return capturedOnCodeScanned;
}
