/**
 * @format
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import NetInfo, {
  NetInfoCellularGeneration,
  NetInfoState,
  NetInfoStateType,
} from '@react-native-community/netinfo';
import App from '../App';
import mqtt from 'mqtt';
import { Buffer } from 'buffer';
import { getSafeConfirmedTopic, MQTT_TOPICS } from '../src/constants/config';
import { useAlarmStore } from '../src/store/use-alarm-store';
import { BottomTabNavigator } from '../src/navigation/bottom-tab-navigator';

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => undefined),
    removeItem: jest.fn(async () => undefined),
  },
}));

jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  NetInfoStateType: {
    none: 'none',
    bluetooth: 'bluetooth',
    cellular: 'cellular',
  },
  NetInfoCellularGeneration: {
    '2g': '2g',
    '3g': '3g',
  },
  default: {
    fetch: jest.fn(async () => ({
      isConnected: true,
      isInternetReachable: true,
      type: 'wifi',
    })),
    refresh: jest.fn(async () => ({
      isConnected: true,
      isInternetReachable: true,
      type: 'wifi',
    })),
    addEventListener: jest.fn(() => jest.fn()),
  },
}));

jest.mock('react-native-qrcode-svg', () => {
  const ReactLib = require('react');
  const { View } = require('react-native');
  return (props: Record<string, unknown>) =>
    ReactLib.createElement(View, { testID: 'qr-code', ...props });
});

jest.mock('react-native-vision-camera', () => {
  const ReactLib = require('react');
  const { View } = require('react-native');
  return {
    Camera: () => ReactLib.createElement(View),
    useCameraDevice: () => ({ id: 'back' }),
    useCameraPermission: () => ({
      hasPermission: true,
      requestPermission: jest.fn(async () => true),
    }),
    useCodeScanner: jest.fn(() => ({})),
  };
});

// Real SafeAreaProvider waits for native inset measurement; use the library's mock.
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

jest.mock('mqtt', () => ({
  __esModule: true,
  default: {
    connect: jest.fn(() => ({
      connected: false,
      reconnecting: false,
      on: jest.fn(),
      subscribe: jest.fn(),
      publish: jest.fn(),
      reconnect: jest.fn(),
      removeAllListeners: jest.fn(),
      end: jest.fn(),
    })),
  },
}));

test('renders GatePass root app without crashing', async () => {
  jest.useFakeTimers();
  let tree!: ReactTestRenderer.ReactTestRenderer;

  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(<App />);
  });

  await ReactTestRenderer.act(async () => {
    tree.unmount();
  });

  jest.useRealTimers();
});

function getAllText(tree: ReactTestRenderer.ReactTestRenderer): string {
  return tree.root
    .findAllByType(require('react-native').Text)
    .map(node => node.props.children)
    .flat(Infinity)
    .join(' ');
}

test('shows the splash first, then onboarding for a signed-out user', async () => {
  jest.useFakeTimers();
  let tree!: ReactTestRenderer.ReactTestRenderer;

  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(<App />);
  });
  expect(getAllText(tree)).toContain('SMART SITE ACCESS');

  // Let saved data load and the splash animation finish.
  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(2_000);
  });
  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(1_000);
  });

  const text = getAllText(tree);
  expect(text).not.toContain('SMART SITE ACCESS');
  expect(text).toContain('Your worksite access, made simple.');
  expect(text).toContain('Continue with email');
  expect(text).not.toContain('My Pass');

  await ReactTestRenderer.act(async () => {
    tree.unmount();
  });
  jest.useRealTimers();
});

test('shows offline status and retries the network check', async () => {
  const offlineState: NetInfoState = {
    type: NetInfoStateType.none,
    isConnected: false,
    isInternetReachable: false,
    details: null,
  };
  const onlineState: NetInfoState = {
    type: NetInfoStateType.bluetooth,
    isConnected: true,
    isInternetReachable: true,
    details: { isConnectionExpensive: false },
  };
  jest.mocked(NetInfo.fetch).mockResolvedValueOnce(offlineState);
  jest.mocked(NetInfo.refresh).mockResolvedValueOnce(onlineState);

  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(<App />);
  });
  expect(getAllText(tree)).toContain('No internet connection.');

  const retryButton = tree.root.findByProps({ accessibilityLabel: 'Retry' });
  await ReactTestRenderer.act(async () => {
    await retryButton.props.onPress();
  });
  expect(NetInfo.refresh).toHaveBeenCalledTimes(1);
  expect(getAllText(tree)).not.toContain('No internet connection.');

  await ReactTestRenderer.act(async () => {
    tree.unmount();
  });
});

test('shows a slow-network banner on a 2G or 3G connection', async () => {
  const slowState: NetInfoState = {
    type: NetInfoStateType.cellular,
    isConnected: true,
    isInternetReachable: true,
    details: {
      isConnectionExpensive: true,
      cellularGeneration: NetInfoCellularGeneration['3g'],
      carrier: null,
    },
  };
  jest.mocked(NetInfo.fetch).mockResolvedValueOnce(slowState);

  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(<App />);
  });
  expect(getAllText(tree)).toContain(
    'Slow 2G/3G connection. Some requests may take longer.',
  );

  await ReactTestRenderer.act(async () => {
    tree.unmount();
  });
});

test('opens Visitor Mode from the welcome screen and returns', async () => {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(<App />);
  });
  const pressButton = async (label: string) => {
    const button = tree.root.findByProps({ accessibilityLabel: label });
    await ReactTestRenderer.act(async () => button.props.onPress());
  };

  await pressButton('Visitor check-in');
  expect(getAllText(tree)).toContain('Welcome to GatePass');
  await pressButton('Exit Kiosk');
  expect(getAllText(tree)).toContain('Continue with email');

  await ReactTestRenderer.act(async () => {
    tree.unmount();
  });
});

test('completes onboarding, email OTP login, and logout navigation', async () => {
  jest.useFakeTimers();
  let tree!: ReactTestRenderer.ReactTestRenderer;

  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(<App />);
  });
  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(2_000);
  });
  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(1_000);
  });
  jest.useRealTimers();

  const pressButton = async (label: string) => {
    const button = tree.root.findByProps({ accessibilityLabel: label });
    await ReactTestRenderer.act(async () => {
      const result: unknown = button.props.onPress();
      if (result instanceof Promise) {
        await result;
      }
    });
  };

  await pressButton('Continue with email');
  const emailInput = tree.root.findByProps({
    accessibilityLabel: 'Work email',
  });
  await ReactTestRenderer.act(async () => {
    emailInput.props.onChangeText('alex@example.com');
  });
  await pressButton('Send verification code');
  expect(getAllText(tree)).toContain('Check your inbox');
  expect(getAllText(tree)).toContain('al•••@example.com');

  const otpInput = tree.root.findByProps({
    accessibilityLabel: '6-digit email verification code',
  });
  await ReactTestRenderer.act(async () => {
    otpInput.props.onChangeText('123456');
  });
  await pressButton('Verify and continue');
  expect(getAllText(tree)).toContain('My Pass');

  // Worker role sees My Pass, Activity, and Profile (Scanner and Alerts are hidden).
  const tabLabels = [
    ...new Set(
      tree.root
        .findAllByProps({ accessibilityRole: 'tab' })
        .map(tab => tab.props.accessibilityLabel),
    ),
  ];
  expect(tabLabels).toEqual(['My Pass', 'Activity', 'Profile']);
  expect(getAllText(tree)).not.toContain('Trigger Evacuation');

  // An evacuation covers any tab; once marked safe, the worker can leave it.
  await pressButton('Activity');
  await ReactTestRenderer.act(async () => {
    useAlarmStore.getState().receiveAlarm({ alarmId: 'EVAC-APP-1' });
  });
  expect(getAllText(tree)).toContain('Evacuate now');
  expect(
    tree.root.findAllByProps({ accessibilityLabel: 'Go to My Pass' }),
  ).toHaveLength(0);
  const client = jest.mocked(mqtt.connect).mock.results.at(-1)?.value;
  const message = { alarmId: 'EVAC-APP-1', workerId: 'W001', time: Date.now() };
  await ReactTestRenderer.act(async () => {
    for (const [event, listener] of client.on.mock.calls) {
      if (event === 'message') {
        listener(
          getSafeConfirmedTopic('W001'),
          Buffer.from(JSON.stringify(message)),
          {},
        );
      }
    }
  });
  await pressButton('Go to My Pass');
  expect(getAllText(tree)).not.toContain('You are marked safe');
  expect(tree.root.findByType(BottomTabNavigator).props.activeTab).toBe(
    'WorkerPass',
  );

  // The all-clear covers the current tab, then returns the worker to it.
  await pressButton('Activity');
  await ReactTestRenderer.act(async () => {
    for (const [event, listener] of client.on.mock.calls) {
      if (event === 'message') {
        listener(
          MQTT_TOPICS.evacuation,
          Buffer.from(
            JSON.stringify({ alarmId: 'EVAC-APP-1', status: 'CLEARED' }),
          ),
          {},
        );
      }
    }
  });
  expect(getAllText(tree)).toContain('All clear');
  await pressButton('Continue');
  expect(getAllText(tree)).not.toContain('All clear');
  expect(tree.root.findByType(BottomTabNavigator).props.activeTab).toBe(
    'Activity',
  );

  await pressButton('Profile');
  expect(getAllText(tree)).toContain('alex@example.com');

  await pressButton('Log out');
  expect(getAllText(tree)).toContain('Log out of GatePass?');

  await pressButton('Confirm log out');
  expect(getAllText(tree)).toContain('Continue with email');

  // Manager login exposes Scanner and Trigger Evacuation -> Scanner navigation.
  await pressButton('Continue with email');
  const managerEmailInput = tree.root.findByProps({
    accessibilityLabel: 'Work email',
  });
  await ReactTestRenderer.act(async () => {
    managerEmailInput.props.onChangeText('site.manager@example.com');
  });
  await pressButton('Send verification code');

  const managerOtpInput = tree.root.findByProps({
    accessibilityLabel: '6-digit email verification code',
  });
  await ReactTestRenderer.act(async () => {
    managerOtpInput.props.onChangeText('123456');
  });
  await pressButton('Verify and continue');

  const managerTabLabels = [
    ...new Set(
      tree.root
        .findAllByProps({ accessibilityRole: 'tab' })
        .map(tab => tab.props.accessibilityLabel),
    ),
  ];
  expect(managerTabLabels).toEqual([
    'My Pass',
    'Scanner',
    'Activity',
    'Profile',
  ]);
  expect(getAllText(tree)).toContain('Trigger Evacuation');

  // Tapping Trigger Evacuation opens the 4-digit passcode confirmation sheet.
  await pressButton('Trigger Evacuation');
  expect(getAllText(tree)).toContain('Confirm Evacuation');
  expect(getAllText(tree)).not.toContain('Evacuation Scanner');

  const passcodeInput = tree.root.findByProps({
    accessibilityLabel: '4-digit evacuation passcode',
  });
  await ReactTestRenderer.act(async () => {
    passcodeInput.props.onChangeText('1234');
  });
  await pressButton('Confirm Evacuation');

  // Manager is locked onto Evacuation Scanner and the Bottom Tab Bar is hidden.
  expect(getAllText(tree)).toContain('Evacuation Scanner');
  expect(getAllText(tree)).toContain('Marked as Safe');
  expect(tree.root.findAllByType(BottomTabNavigator)).toHaveLength(0);

  // Ending evacuation clears state and restores the normal Bottom Tab Bar.
  await pressButton('End Evacuation');
  expect(getAllText(tree)).toContain('End Evacuation?');
  await pressButton('Confirm end evacuation');

  expect(getAllText(tree)).toContain('Gate Scanner');
  expect(getAllText(tree)).toContain('Evacuation ended');
  expect(getAllText(tree)).not.toContain('All clear');
  const restoredTabLabels = [
    ...new Set(
      tree.root
        .findByType(BottomTabNavigator)
        .findAllByProps({ accessibilityRole: 'tab' })
        .map(tab => tab.props.accessibilityLabel),
    ),
  ];
  expect(restoredTabLabels).toEqual([
    'My Pass',
    'Scanner',
    'Activity',
    'Profile',
  ]);

  await pressButton('Profile');
  await pressButton('Log out');
  await pressButton('Confirm log out');

  await ReactTestRenderer.act(async () => {
    tree.unmount();
  });
});
