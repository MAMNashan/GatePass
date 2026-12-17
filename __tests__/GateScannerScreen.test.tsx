import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { GateScannerScreen } from '../src/screens/gate-scanner-screen';
import { useGateStore } from '../src/store/use-gate-store';
import { createQrPassPayload } from '../src/utils/qr-validator';

const mockRequestPermission = jest.fn();
let mockHasPermission = true;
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

// The screen mounts a bottom sheet, which reads safe-area insets.
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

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
    useCameraDevice: () => ({ id: 'back-camera' }),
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

describe('GateScannerScreen camera states & scan lock', () => {
  beforeEach(() => {
    jest.useRealTimers();
    mockHasPermission = true;
    mockSystemPermissionStatus = 'not-determined';
    capturedOnCodeScanned = null;
    lastCameraProps = {};
    mockRequestPermission.mockReset();
    useGateStore.getState().clearHistory();
  });

  test('renders permission recovery UI when camera permission is denied', async () => {
    mockHasPermission = false;
    let tree!: ReactTestRenderer.ReactTestRenderer;

    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <GateScannerScreen isActiveTab={true} onOpenActivityLog={jest.fn()} />,
      );
    });

    const texts = tree.root
      .findAllByType(require('react-native').Text)
      .map(node => node.props.children)
      .flat()
      .join(' ');

    expect(texts).toContain('Allow Camera Access to Scan Passes');
    expect(texts).toContain('Enable Camera Access');

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });

  test('activates camera when permission is granted and locks scanner after one scan', async () => {
    mockHasPermission = true;
    let tree!: ReactTestRenderer.ReactTestRenderer;

    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <GateScannerScreen isActiveTab={true} onOpenActivityLog={jest.fn()} />,
      );
    });

    expect(lastCameraProps.isActive).toBe(true);
    expect(capturedOnCodeScanned).not.toBeNull();

    const validQr = JSON.stringify(createQrPassPayload('W001', 'SITE-1'));

    await ReactTestRenderer.act(async () => {
      capturedOnCodeScanned?.([{ value: validQr }]);
      // Second immediate callback while locked should be ignored
      capturedOnCodeScanned?.([{ value: validQr }]);
    });

    // Camera stays on (no restart delay); the lock ignores the repeat read.
    expect(lastCameraProps.isActive).toBe(true);
    expect(useGateStore.getState().activityLog).toHaveLength(1);

    const texts = tree.root
      .findAllByType(require('react-native').Text)
      .map(node => node.props.children)
      .flat()
      .join(' ');
    expect(texts).toContain('ALLOWED');
    expect(texts).toContain('Employee Checked In');

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });

  test('shows Open Settings straight away when iOS permission was denied before', async () => {
    mockHasPermission = false;
    mockSystemPermissionStatus = 'denied';
    let tree!: ReactTestRenderer.ReactTestRenderer;

    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <GateScannerScreen isActiveTab={true} onOpenActivityLog={jest.fn()} />,
      );
    });

    expect(getAllText(tree)).toContain('Open iPhone Settings');

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });

  test('resumes automatically, ignores a phone still held up, and denies a reused pass', async () => {
    jest.useFakeTimers();
    let tree!: ReactTestRenderer.ReactTestRenderer;

    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <GateScannerScreen isActiveTab={true} onOpenActivityLog={jest.fn()} />,
      );
    });

    const passA = JSON.stringify(createQrPassPayload('W001', 'SITE-1'));
    const passB = JSON.stringify(createQrPassPayload('W002', 'SITE-1'));

    await ReactTestRenderer.act(async () => {
      capturedOnCodeScanned?.([{ value: passA }]);
    });
    expect(useGateStore.getState().activityLog).toHaveLength(1);

    // After the lock period, the same code (phone still in view) is ignored.
    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(3_000);
      capturedOnCodeScanned?.([{ value: passA }]);
    });
    expect(useGateStore.getState().activityLog).toHaveLength(1);
    expect(getAllText(tree)).toContain('ALLOWED');

    // A different worker scans normally.
    await ReactTestRenderer.act(async () => {
      capturedOnCodeScanned?.([{ value: passB }]);
    });
    expect(useGateStore.getState().activityLog).toHaveLength(2);

    // Pass A shown again (e.g. a screenshot) is denied, not toggled.
    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(3_000);
      capturedOnCodeScanned?.([{ value: passA }]);
    });
    expect(useGateStore.getState().activityLog).toHaveLength(2);
    expect(getAllText(tree)).toContain('Pass already used');

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });

  test('opens entry details when a recent activity row is tapped', async () => {
    useGateStore
      .getState()
      .recordAccessScan(createQrPassPayload('W002', 'SITE-1'));

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <GateScannerScreen isActiveTab onOpenActivityLog={jest.fn()} />,
      );
    });
    expect(getAllText(tree)).not.toContain('Pass verified at the gate');

    const [row] = tree.root.findAllByProps({
      accessibilityLabel: 'View Maya Silva details',
    });
    await ReactTestRenderer.act(async () => {
      row.props.onPress();
    });
    expect(getAllText(tree)).toContain('Pass verified at the gate');

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });
});

function getAllText(tree: ReactTestRenderer.ReactTestRenderer): string {
  return tree.root
    .findAllByType(require('react-native').Text)
    .map(node => node.props.children)
    .flat(Infinity)
    .join(' ');
}
