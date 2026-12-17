import React from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { APP_CONFIG } from '../src/constants/config';
import { GateScannerScreen } from '../src/screens/gate-scanner-screen';
import { useGateStore } from '../src/store/use-gate-store';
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
