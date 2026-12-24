import React from 'react';
import { Animated, Text } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import App from '../App';
import {
  fetchAndLogDevFcmToken,
  flushPendingPushNotifications,
  getLastKnownFcmToken,
  getPendingPushNotificationCount,
  handleIncomingPushNotification,
  initializePushNotifications,
  parsePushAlarmPayload,
  PushMessagingClient,
  PushRemoteMessage,
  registerBackgroundPushHandler,
  registerPushMessagingClient,
  resetPushNotificationServiceForTests,
} from '../src/api/services/push-notification-service';
import { resetAlarmSoundForTests } from '../src/api/services/alarm-sound';
import { resetDatabaseForTests } from '../src/db';
import {
  flushAlarmDatabaseWrites,
  useAlarmStore,
} from '../src/store/use-alarm-store';
import { useAuthStore } from '../src/store/use-auth-store';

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

jest.mock('../src/components/splash-screen', () => ({
  AnimatedSplashScreen: () => null,
}));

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

function getAllText(tree: ReactTestRenderer.ReactTestRenderer): string {
  return tree.root
    .findAllByType(Text)
    .map(node => node.props.children)
    .flat(Infinity)
    .join(' ');
}

function createMockPushClient(
  initialNotification: PushRemoteMessage | null = null,
) {
  let foregroundHandler: ((message: PushRemoteMessage) => void) | null = null;
  let backgroundOpenHandler: ((message: PushRemoteMessage) => void) | null =
    null;
  let headlessHandler: ((message: PushRemoteMessage) => Promise<void>) | null =
    null;

  const unsubscribeForeground = jest.fn(() => {
    foregroundHandler = null;
  });
  const unsubscribeBackground = jest.fn(() => {
    backgroundOpenHandler = null;
  });

  const client: PushMessagingClient = {
    onMessage: jest.fn(listener => {
      foregroundHandler = listener;
      return unsubscribeForeground;
    }),
    onNotificationOpenedApp: jest.fn(listener => {
      backgroundOpenHandler = listener;
      return unsubscribeBackground;
    }),
    getInitialNotification: jest.fn(async () => initialNotification),
    setBackgroundMessageHandler: jest.fn(handler => {
      headlessHandler = handler;
    }),
  };

  return {
    client,
    unsubscribeForeground,
    unsubscribeBackground,
    emitForeground: (message: PushRemoteMessage) => {
      foregroundHandler?.(message);
    },
    emitBackgroundOpen: (message: PushRemoteMessage) => {
      backgroundOpenHandler?.(message);
    },
    emitHeadlessBackground: async (message: PushRemoteMessage) => {
      await headlessHandler?.(message);
    },
  };
}

describe('W2-06: push-notification-service', () => {
  beforeEach(async () => {
    resetPushNotificationServiceForTests();
    await resetDatabaseForTests();
    useAlarmStore.getState().resetAlarms();
    useAuthStore.getState().clearSession();
  });

  afterEach(async () => {
    resetAlarmSoundForTests();
    await flushAlarmDatabaseWrites();
    resetPushNotificationServiceForTests();
    useAlarmStore.getState().resetAlarms();
    useAuthStore.getState().clearSession();
    jest.restoreAllMocks();
  });

  test('fails safely as a no-op when native Firebase messaging is unavailable', () => {
    const cleanup = initializePushNotifications();
    expect(typeof cleanup).toBe('function');
    expect(() => cleanup()).not.toThrow();
    expect(registerBackgroundPushHandler()).toBe(false);
  });

  test('parses FCM string data fields, snake_case fields, embedded JSON/object payload, notification fallbacks, and ignores non-evacuation pushes', () => {
    expect(
      parsePushAlarmPayload({
        sentTime: 1_798_500_000_000,
        notification: {
          title: 'Emergency Evacuation',
          body: 'Evacuate South Wing',
        },
        data: {
          type: 'EVACUATION',
          alarmId: 'EVAC-PUSH-01',
          sequence: '42',
          issuedAt: '1798500000000',
          status: 'ACTIVE',
          triggeredBy: 'site.manager@example.com',
        },
      }),
    ).toEqual({
      alarmId: 'EVAC-PUSH-01',
      message: 'Evacuate South Wing',
      sequence: 42,
      issuedAt: 1_798_500_000_000,
      status: 'ACTIVE',
      triggeredBy: 'site.manager@example.com',
    });

    // Supports embedded JSON payload and evacuationId alias.
    expect(
      parsePushAlarmPayload({
        data: {
          payload: JSON.stringify({
            evacuationId: 'EVAC-EMBED-02',
            message: 'Proceed to Gate B',
            sequence: 7,
          }),
        },
      }),
    ).toEqual({
      alarmId: 'EVAC-EMBED-02',
      message: 'Proceed to Gate B',
      sequence: 7,
      status: 'ACTIVE',
    });

    // Supports snake_case keys and nested object payload (e.g. APNs dictionary).
    expect(
      parsePushAlarmPayload({
        data: {
          payload: {
            alarm_id: 'EVAC-SNAKE-03',
            issued_at: '1798500099000',
            triggered_by: 'safety.manager@example.com',
          },
        },
        notification: {
          title: 'Site Evacuation',
        },
      }),
    ).toEqual({
      alarmId: 'EVAC-SNAKE-03',
      message: 'Site Evacuation',
      issuedAt: 1_798_500_099_000,
      status: 'ACTIVE',
      triggeredBy: 'safety.manager@example.com',
    });

    // Non-evacuation notifications are ignored.
    expect(
      parsePushAlarmPayload({
        data: { type: 'CHAT', alarmId: 'EVAC-IGNORED' },
      }),
    ).toBeNull();
    expect(
      parsePushAlarmPayload({
        notification: { title: 'Welcome', body: 'Hello' },
        data: {},
      }),
    ).toBeNull();
  });

  test('handles foreground, background-open, and killed-state push notifications and cleans up listeners', async () => {
    const killedMessage: PushRemoteMessage = {
      data: {
        type: 'EVACUATION',
        alarmId: 'EVAC-KILLED-1',
        message: 'Killed state evacuation',
        sequence: '10',
        issuedAt: '1798500010000',
      },
    };
    const mock = createMockPushClient(killedMessage);
    const onHandled = jest.fn();

    const cleanup = initializePushNotifications({
      client: mock.client,
      onHandled,
    });

    // Wait for killed-state getInitialNotification promise.
    await Promise.resolve();
    await Promise.resolve();

    expect(useAlarmStore.getState().activeAlarm).toMatchObject({
      alarmId: 'EVAC-KILLED-1',
      message: 'Killed state evacuation',
      sequence: 10,
    });
    expect(onHandled).toHaveBeenCalledWith({
      handled: true,
      source: 'killed',
      alarmId: 'EVAC-KILLED-1',
      outcome: 'activated',
    });

    // Foreground push with a newer alarmId queues cleanly.
    mock.emitForeground({
      data: {
        alarmId: 'EVAC-FG-2',
        message: 'Foreground evacuation',
        sequence: '11',
      },
    });
    expect(
      useAlarmStore.getState().alarmQueue.map(item => item.alarmId),
    ).toEqual(['EVAC-FG-2']);

    // Background-open tap with another newer alarmId queues cleanly.
    mock.emitBackgroundOpen({
      data: {
        alarmId: 'EVAC-BG-3',
        message: 'Background tap evacuation',
        sequence: '12',
      },
    });
    expect(
      useAlarmStore.getState().alarmQueue.map(item => item.alarmId),
    ).toEqual(['EVAC-FG-2', 'EVAC-BG-3']);

    // Cleanup unsubscribes all listeners.
    cleanup();
    expect(mock.unsubscribeForeground).toHaveBeenCalledTimes(1);
    expect(mock.unsubscribeBackground).toHaveBeenCalledTimes(1);
  });

  test('buffers killed-state and background taps until app/auth hydration completes, then flushes without dropping', async () => {
    let appReady = false;
    const killedMessage: PushRemoteMessage = {
      data: {
        type: 'EVACUATION',
        alarmId: 'EVAC-COLD-DEFERRED',
        message: 'Cold start evacuation',
        sequence: '50',
        issuedAt: '1798530000000',
      },
    };
    const mock = createMockPushClient(killedMessage);
    const onHandled = jest.fn();

    const cleanup = initializePushNotifications({
      client: mock.client,
      isReady: () => appReady,
      onHandled,
    });

    await Promise.resolve();
    await Promise.resolve();

    // Deferred while hydration/auth is still settling.
    expect(useAlarmStore.getState().activeAlarm).toBeNull();
    expect(getPendingPushNotificationCount()).toBe(1);
    expect(onHandled).toHaveBeenCalledWith({
      handled: false,
      deferred: true,
      source: 'killed',
      alarmId: 'EVAC-COLD-DEFERRED',
    });

    // Duplicate tap while still deferred is coalesced.
    mock.emitBackgroundOpen(killedMessage);
    expect(getPendingPushNotificationCount()).toBe(1);

    // Once hydration completes, flushing delivers the initial alarm cleanly.
    appReady = true;
    const flushed = flushPendingPushNotifications();
    expect(getPendingPushNotificationCount()).toBe(0);
    expect(flushed).toEqual([
      {
        handled: true,
        source: 'killed',
        alarmId: 'EVAC-COLD-DEFERRED',
        outcome: 'activated',
      },
    ]);
    expect(useAlarmStore.getState().activeAlarm).toMatchObject({
      alarmId: 'EVAC-COLD-DEFERRED',
      message: 'Cold start evacuation',
      sequence: 50,
    });

    cleanup();
  });

  test('deduplicates against seenAlarmIds when an alarm arrives via both MQTT and Push in either order', async () => {
    // Case 1: MQTT delivers first -> Push with same alarmId is ignored as duplicate.
    const mqttOutcome = useAlarmStore.getState().receiveAlarm(
      {
        alarmId: 'EVAC-SHARED-01',
        message: 'From MQTT',
        sequence: 100,
        issuedAt: 1_798_510_000_000,
      },
      1_798_510_000_000,
    );
    expect(mqttOutcome).toBe('activated');

    const pushAfterMqtt = handleIncomingPushNotification(
      {
        data: {
          alarmId: 'EVAC-SHARED-01',
          message: 'From Push',
          sequence: '100',
          issuedAt: '1798510000000',
        },
      },
      'foreground',
    );
    expect(pushAfterMqtt).toEqual({
      handled: false,
      source: 'foreground',
      alarmId: 'EVAC-SHARED-01',
      outcome: 'duplicate',
    });
    expect(useAlarmStore.getState().alarmQueue).toEqual([]);

    // Case 2: Headless background push delivers first -> MQTT redelivery is ignored as duplicate.
    useAlarmStore.getState().resetAlarms();
    const mock = createMockPushClient(null);
    expect(registerBackgroundPushHandler(mock.client)).toBe(true);

    await mock.emitHeadlessBackground({
      data: {
        alarmId: 'EVAC-SHARED-02',
        message: 'From Push First',
        sequence: '101',
        issuedAt: '1798520000000',
      },
    });
    expect(useAlarmStore.getState().activeAlarm?.alarmId).toBe(
      'EVAC-SHARED-02',
    );

    const mqttAfterPush = useAlarmStore.getState().receiveAlarm(
      {
        alarmId: 'EVAC-SHARED-02',
        message: 'From MQTT Redelivery',
        sequence: 101,
        issuedAt: 1_798_520_000_000,
      },
      1_798_520_001_000,
    );
    expect(mqttAfterPush).toBe('duplicate');
    expect(useAlarmStore.getState().alarmQueue).toEqual([]);
  });

  test('routes killed-state launch and background tap into App EmergencyOverlay even when auth/hydration completes after launch', async () => {
    jest.spyOn(Animated, 'loop').mockImplementation(() => ({
      start: jest.fn(),
      stop: jest.fn(),
      reset: jest.fn(),
    }));
    const killedNotification: PushRemoteMessage = {
      data: {
        type: 'EVACUATION',
        alarmId: 'EVAC-KILLED-APP-1',
        message: 'Cold start alarm screen test',
        sequence: '201',
        issuedAt: '1798540000000',
      },
    };
    const mock = createMockPushClient(killedNotification);
    registerPushMessagingClient(mock.client);

    // Start cold with auth restoring and alarm store not yet hydrated.
    useAuthStore.setState({
      user: null,
      role: null,
      tokens: null,
      isRestoring: true,
    });
    useAlarmStore.setState({
      hasHydrated: false,
      activeAlarm: null,
      alarmQueue: [],
      seenAlarmIds: [],
    });

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(React.createElement(App));
    });
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });

    // Notification was captured on mount and buffered instead of dropped.
    expect(getPendingPushNotificationCount()).toBe(1);
    expect(useAlarmStore.getState().activeAlarm).toBeNull();

    // Auth session restore and alarm hydration now finish -> EmergencyOverlay opens immediately.
    await ReactTestRenderer.act(async () => {
      useAuthStore.setState({
        user: {
          id: 'user-priya-nair',
          email: 'priya.nair@example.com',
          name: 'Priya Nair',
          role: 'worker',
        },
        role: 'worker',
        tokens: {
          accessToken: 'access-token',
          refreshToken: 'refresh-token',
          tokenType: 'Bearer',
          expiresIn: 3600,
        },
        isRestoring: false,
      });
      useAlarmStore.setState({ hasHydrated: true });
    });

    expect(getPendingPushNotificationCount()).toBe(0);
    expect(useAlarmStore.getState().activeAlarm?.alarmId).toBe(
      'EVAC-KILLED-APP-1',
    );
    const overlayText = getAllText(tree);
    expect(overlayText).toContain('EMERGENCY EVACUATION');
    expect(overlayText).toContain('Cold start alarm screen test');
    expect(overlayText).toContain('EVAC-KILLED-APP-1');

    // Background tap for a newer evacuation queues cleanly; duplicate tap is ignored.
    await ReactTestRenderer.act(async () => {
      mock.emitBackgroundOpen({
        data: {
          type: 'EVACUATION',
          alarmId: 'EVAC-BG-TAP-2',
          message: 'Second background tap alarm',
          sequence: '202',
          issuedAt: '1798540010000',
        },
      });
      mock.emitBackgroundOpen({
        data: {
          type: 'EVACUATION',
          alarmId: 'EVAC-KILLED-APP-1',
          message: 'Duplicate tap of first alarm',
          sequence: '203',
          issuedAt: '1798540020000',
        },
      });
    });

    expect(
      useAlarmStore.getState().alarmQueue.map(item => item.alarmId),
    ).toEqual(['EVAC-BG-TAP-2']);

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });

  test('fetches, logs, and refreshes FCM device token in __DEV__, and returns null safely when Firebase is unavailable', async () => {
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});

    try {
      // Safe no-op when native Firebase client is absent.
      expect(await fetchAndLogDevFcmToken()).toBeNull();
      expect(getLastKnownFcmToken()).toBeNull();

      const refreshHolder: { emit: ((token: string) => void) | null } = {
        emit: null,
      };
      const unsubscribeTokenRefresh = jest.fn(() => {
        refreshHolder.emit = null;
      });
      const requestPermission = jest.fn(async () => 1);
      const registerDeviceForRemoteMessages = jest.fn(async () => undefined);
      const getToken = jest.fn(async () => 'fcm-test-device-token-123456');

      const mock = createMockPushClient(null);
      const clientWithTokens: PushMessagingClient = {
        ...mock.client,
        requestPermission,
        registerDeviceForRemoteMessages,
        getToken,
        onTokenRefresh: jest.fn(listener => {
          refreshHolder.emit = listener;
          return unsubscribeTokenRefresh;
        }),
      };

      const cleanup = initializePushNotifications({ client: clientWithTokens });
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();

      expect(requestPermission).toHaveBeenCalledTimes(1);
      expect(registerDeviceForRemoteMessages).toHaveBeenCalledTimes(1);
      expect(getToken).toHaveBeenCalledTimes(1);
      expect(getLastKnownFcmToken()).toBe('fcm-test-device-token-123456');
      expect(logSpy).toHaveBeenCalledWith(
        expect.stringContaining('fcm-test-device-token-123456'),
      );

      // Token rotation updates cached token and logs in __DEV__.
      refreshHolder.emit?.('fcm-rotated-device-token-999999');
      expect(getLastKnownFcmToken()).toBe('fcm-rotated-device-token-999999');
      expect(logSpy).toHaveBeenCalledWith(
        expect.stringContaining('fcm-rotated-device-token-999999'),
      );

      cleanup();
      expect(unsubscribeTokenRefresh).toHaveBeenCalledTimes(1);
    } finally {
      logSpy.mockRestore();
    }
  });
});
