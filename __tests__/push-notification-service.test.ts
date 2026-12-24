import {
  handleIncomingPushNotification,
  initializePushNotifications,
  parsePushAlarmPayload,
  PushMessagingClient,
  PushRemoteMessage,
  registerBackgroundPushHandler,
  resetPushNotificationServiceForTests,
} from '../src/api/services/push-notification-service';
import {
  flushAlarmDatabaseWrites,
  useAlarmStore,
} from '../src/store/use-alarm-store';

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => undefined),
    removeItem: jest.fn(async () => undefined),
  },
}));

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
  beforeEach(() => {
    resetPushNotificationServiceForTests();
    useAlarmStore.getState().resetAlarms();
  });

  afterEach(async () => {
    await flushAlarmDatabaseWrites();
    resetPushNotificationServiceForTests();
    useAlarmStore.getState().resetAlarms();
  });

  test('fails safely as a no-op when native Firebase messaging is unavailable', () => {
    const cleanup = initializePushNotifications();
    expect(typeof cleanup).toBe('function');
    expect(() => cleanup()).not.toThrow();
    expect(registerBackgroundPushHandler()).toBe(false);
  });

  test('parses FCM string data fields, embedded JSON payload, notification fallbacks, and ignores non-evacuation pushes', () => {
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
});
