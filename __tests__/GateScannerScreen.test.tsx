import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { GateScannerScreen } from '../src/screens/GateScannerScreen';
import { useGateStore } from '../src/stores/useGateStore';
import { createQrPassPayload } from '../src/utils/qrValidator';

const mockRequestPermission = jest.fn();
let mockHasPermission = true;
let capturedOnCodeScanned: ((codes: Array<{ value?: string }>) => void) | null =
  null;
let lastCameraProps: Record<string, unknown> = {};

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => undefined),
    removeItem: jest.fn(async () => undefined),
  },
}));

jest.mock('react-native-vision-camera', () => {
  const ReactLib = require('react');
  const { View } = require('react-native');

  return {
    Camera: (props: Record<string, unknown>) => {
      lastCameraProps = props;
      return ReactLib.createElement(View, { testID: 'vision-camera' });
    },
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
    mockHasPermission = true;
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

    const cameraNode = tree.root.findByProps({ testID: 'vision-camera' });
    expect(cameraNode.parent?.props.isActive).toBe(false);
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
});
