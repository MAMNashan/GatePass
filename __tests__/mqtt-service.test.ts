import AsyncStorage from '@react-native-async-storage/async-storage';
import { Buffer } from 'buffer';
import mqtt, { IClientOptions, MqttClient } from 'mqtt';
import {
  clearRetainedEvacuation,
  computeReconnectDelayMs,
  connectMQTT,
  disconnectMQTT,
  getMqttErrorHint,
  getMqttIndicatorState,
  getOrCreateMqttClientId,
  publishEvacuationTrigger,
  publishGateUnlock,
  publishMarkSafe,
  resetMqttServiceForTests,
} from '../src/api/services/mqtt-service';
import {
  APP_CONFIG,
  getPresenceTopic,
  MQTT_TOPICS,
} from '../src/constants/config';

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => undefined),
    removeItem: jest.fn(async () => undefined),
  },
}));

jest.mock('mqtt', () => ({
  __esModule: true,
  default: {
    connect: jest.fn(),
  },
}));

type EventHandler = (...args: unknown[]) => void;

interface MockMqttClient {
  connected: boolean;
  reconnecting: boolean;
  on: jest.Mock<MockMqttClient, [string, EventHandler]>;
  subscribe: jest.Mock<
    MockMqttClient,
    [string, { qos: number }, ((err?: Error | null) => void)?]
  >;
  publish: jest.Mock<
    MockMqttClient,
    [
      string,
      string,
      { qos: number; retain?: boolean },
      ((err?: Error | null) => void)?,
    ]
  >;
  reconnect: jest.Mock<MockMqttClient, []>;
  removeAllListeners: jest.Mock<MockMqttClient, []>;
  end: jest.Mock<MockMqttClient, [boolean?]>;
  emit: (event: string, ...args: unknown[]) => void;
}

function createMockClient(): MockMqttClient {
  const listeners = new Map<string, EventHandler[]>();

  const client: MockMqttClient = {
    connected: false,
    reconnecting: false,
    on: jest.fn((event: string, handler: EventHandler) => {
      const existing = listeners.get(event) ?? [];
      listeners.set(event, [...existing, handler]);
      return client;
    }),
    subscribe: jest.fn((_topic, _opts, callback) => {
      callback?.(null);
      return client;
    }),
    publish: jest.fn((_topic, _payload, _opts, callback) => {
      callback?.(null);
      return client;
    }),
    reconnect: jest.fn(() => client),
    removeAllListeners: jest.fn(() => {
      listeners.clear();
      return client;
    }),
    end: jest.fn(() => {
      client.connected = false;
      return client;
    }),
    emit: (event: string, ...args: unknown[]) => {
      const handlers = listeners.get(event) ?? [];
      handlers.forEach(handler => handler(...args));
    },
  };

  return client;
}

describe('mqtt-service (W2-03)', () => {
  let mockClient: MockMqttClient;
  let storedValues: Map<string, string>;

  beforeEach(() => {
    jest.useFakeTimers();
    storedValues = new Map<string, string>();
    jest
      .mocked(AsyncStorage.getItem)
      .mockReset()
      .mockImplementation(async key => storedValues.get(key) ?? null);
    jest
      .mocked(AsyncStorage.setItem)
      .mockReset()
      .mockImplementation(async (key, value) => {
        storedValues.set(key, value);
      });

    mockClient = createMockClient();
    jest
      .mocked(mqtt.connect)
      .mockReset()
      .mockReturnValue(mockClient as unknown as MqttClient);
    resetMqttServiceForTests();
  });

  afterEach(() => {
    resetMqttServiceForTests();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  test('persists a deterministic clientId per account in AsyncStorage and reuses it across restarts', async () => {
    const firstId = await getOrCreateMqttClientId('user-alex');
    expect(firstId).toBe(`gatepass-${APP_CONFIG.MQTT_PROJECT_ID}-user-alex`);
    expect(AsyncStorage.setItem).toHaveBeenCalledWith(
      `${APP_CONFIG.MQTT_CLIENT_ID_STORAGE_KEY}:user-alex`,
      firstId,
    );

    // Simulate app restart by clearing in-memory cache while AsyncStorage keeps the ID.
    resetMqttServiceForTests();
    const restartedId = await getOrCreateMqttClientId('user-alex');
    expect(restartedId).toBe(firstId);

    // Distinct accounts get distinct clientIds so Manager and Worker never collide.
    const managerId = await getOrCreateMqttClientId('user-manager');
    expect(managerId).toBe(
      `gatepass-${APP_CONFIG.MQTT_PROJECT_ID}-user-manager`,
    );
    expect(managerId).not.toBe(firstId);
  });

  test('connects as a singleton with clean: false, persisted clientId, and LWT on presence topic', async () => {
    const onStatusChange = jest.fn();
    const onEvacuationMessage = jest.fn();

    const first = await connectMQTT({
      clientIdSeed: 'user-manager',
      onStatusChange,
      onEvacuationMessage,
    });
    const second = await connectMQTT({
      clientIdSeed: 'user-manager',
      onStatusChange,
      onEvacuationMessage,
    });

    expect(first).toBe(second);
    expect(mqtt.connect).toHaveBeenCalledTimes(1);

    const [brokerUrl, options] = jest.mocked(mqtt.connect).mock.calls[0] as [
      string,
      IClientOptions,
    ];
    const expectedClientId = `gatepass-${APP_CONFIG.MQTT_PROJECT_ID}-user-manager`;
    expect(brokerUrl).toBe(APP_CONFIG.MQTT_BROKER_URL);
    expect(options.clientId).toBe(expectedClientId);
    expect(options.clean).toBe(false);
    expect(options.protocolVersion).toBe(4);
    expect(options.reconnectPeriod).toBe(0);
    expect(options.will).toMatchObject({
      topic: getPresenceTopic(expectedClientId),
      qos: 1,
      retain: true,
    });
    const willJson = JSON.parse(
      Buffer.from(options.will?.payload ?? '').toString('utf8'),
    ) as { clientId: string; status: string; reason: string };
    expect(willJson).toMatchObject({
      clientId: expectedClientId,
      status: 'offline',
      reason: 'unexpected_disconnect',
    });
  });

  test('restores QoS 1 evacuation subscription and publishes online presence on every connect/reconnect', async () => {
    const onStatusChange = jest.fn();
    await connectMQTT({
      clientIdSeed: 'user-worker',
      onStatusChange,
      onEvacuationMessage: jest.fn(),
    });

    mockClient.connected = true;
    mockClient.emit('connect');

    const expectedClientId = `gatepass-${APP_CONFIG.MQTT_PROJECT_ID}-user-worker`;
    expect(mockClient.subscribe).toHaveBeenCalledTimes(1);
    expect(mockClient.subscribe).toHaveBeenCalledWith(
      MQTT_TOPICS.evacuation,
      { qos: 1 },
      expect.any(Function),
    );
    expect(mockClient.publish).toHaveBeenCalledWith(
      getPresenceTopic(expectedClientId),
      expect.stringContaining('"status":"online"'),
      { qos: 1, retain: true },
    );
    expect(onStatusChange).toHaveBeenLastCalledWith('connected', null);

    // Simulate drop + reconnect and verify subscription restoration runs again.
    mockClient.connected = false;
    mockClient.emit('offline');
    mockClient.connected = true;
    mockClient.emit('connect');

    expect(mockClient.subscribe).toHaveBeenCalledTimes(2);
  });

  test('applies bounded exponential backoff with jitter and resets after reconnect', async () => {
    expect(computeReconnectDelayMs(1, 0.5)).toBe(1_000);
    expect(computeReconnectDelayMs(2, 0.5)).toBe(2_000);
    expect(computeReconnectDelayMs(3, 0.5)).toBe(4_000);
    expect(computeReconnectDelayMs(10, 0.5)).toBe(
      APP_CONFIG.MQTT_RECONNECT_MAX_MS,
    );
    // Jitter bounds at +/- 25%
    expect(computeReconnectDelayMs(2, 0)).toBe(1_500);
    expect(computeReconnectDelayMs(2, 1)).toBe(2_500);

    jest.spyOn(Math, 'random').mockReturnValue(0.5);
    await connectMQTT({
      clientIdSeed: 'user-backoff',
      onStatusChange: jest.fn(),
      onEvacuationMessage: jest.fn(),
    });

    // Attempt 1 -> 1000ms
    mockClient.emit('offline');
    jest.advanceTimersByTime(999);
    expect(mockClient.reconnect).toHaveBeenCalledTimes(0);
    jest.advanceTimersByTime(1);
    expect(mockClient.reconnect).toHaveBeenCalledTimes(1);

    // Attempt 2 -> 2000ms
    mockClient.emit('close');
    jest.advanceTimersByTime(1_999);
    expect(mockClient.reconnect).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1);
    expect(mockClient.reconnect).toHaveBeenCalledTimes(2);

    // Connect resets backoff back to attempt 1 (1000ms)
    mockClient.connected = true;
    mockClient.emit('connect');
    mockClient.connected = false;
    mockClient.emit('offline');
    jest.advanceTimersByTime(1_000);
    expect(mockClient.reconnect).toHaveBeenCalledTimes(3);
  });

  test('publishes graceful offline presence and calls clean end(false) on disconnectMQTT', async () => {
    const onStatusChange = jest.fn();
    await connectMQTT({
      clientIdSeed: 'user-graceful',
      onStatusChange,
      onEvacuationMessage: jest.fn(),
    });

    mockClient.connected = true;
    mockClient.emit('connect');
    mockClient.publish.mockClear();

    disconnectMQTT();

    const expectedClientId = `gatepass-${APP_CONFIG.MQTT_PROJECT_ID}-user-graceful`;
    expect(mockClient.publish).toHaveBeenCalledWith(
      getPresenceTopic(expectedClientId),
      expect.stringContaining('"reason":"graceful_disconnect"'),
      { qos: 1, retain: true },
      expect.any(Function),
    );
    expect(mockClient.end).toHaveBeenCalledWith(false);
    expect(onStatusChange).toHaveBeenLastCalledWith('disconnected', null);
  });

  test('publishes evacuation trigger, clear retained, safe ack, and gate unlock at QoS 1', async () => {
    const onEvacuationMessage = jest.fn();
    await connectMQTT({
      clientIdSeed: 'user-pub',
      onStatusChange: jest.fn(),
      onEvacuationMessage,
    });
    mockClient.connected = true;
    mockClient.emit('connect');
    mockClient.publish.mockClear();

    await publishMarkSafe('W001', 1_700_000_000_000);
    expect(mockClient.publish).toHaveBeenCalledWith(
      MQTT_TOPICS.safe,
      JSON.stringify({ workerId: 'W001', time: 1_700_000_000_000 }),
      { qos: 1, retain: false },
      expect.any(Function),
    );

    await publishMarkSafe('W002', 1_700_000_000_050, {
      alarmId: 'ALARM-99',
      name: 'Maya Silva',
      timestamp: 1_700_000_000_050,
    });
    expect(mockClient.publish).toHaveBeenCalledWith(
      MQTT_TOPICS.safe,
      JSON.stringify({
        workerId: 'W002',
        time: 1_700_000_000_050,
        alarmId: 'ALARM-99',
        name: 'Maya Silva',
        timestamp: 1_700_000_000_050,
      }),
      { qos: 1, retain: false },
      expect.any(Function),
    );

    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    await publishEvacuationTrigger({
      alarmId: 'ALARM-99',
      message: 'Evacuate North Wing',
      triggeredBy: 'manager@example.com',
      issuedAt: 1_700_000_000_100,
    });
    const publishLogLine = logSpy.mock.calls
      .map(call => String(call[0]))
      .find(text => text.startsWith('[MQTT][publish]'));
    expect(publishLogLine).toContain(`broker=${APP_CONFIG.MQTT_BROKER_URL}`);
    expect(publishLogLine).toContain(
      `clientId=gatepass-${APP_CONFIG.MQTT_PROJECT_ID}-user-pub`,
    );
    expect(publishLogLine).toContain(`topic=${MQTT_TOPICS.evacuation}`);
    expect(publishLogLine).toContain('alarmId=ALARM-99');
    expect(publishLogLine).toContain('retain=true');
    expect(publishLogLine).toContain('qos=1');
    logSpy.mockRestore();

    expect(mockClient.publish).toHaveBeenCalledWith(
      MQTT_TOPICS.evacuation,
      JSON.stringify({
        alarmId: 'ALARM-99',
        message: 'Evacuate North Wing',
        siteId: APP_CONFIG.CURRENT_SITE_ID,
        issuedAt: 1_700_000_000_100,
        triggeredBy: 'manager@example.com',
        status: 'ACTIVE',
      }),
      { qos: 1, retain: true },
      expect.any(Function),
    );

    await clearRetainedEvacuation();
    expect(mockClient.publish).toHaveBeenCalledWith(
      MQTT_TOPICS.evacuation,
      '',
      { qos: 1, retain: true },
      expect.any(Function),
    );

    await publishGateUnlock({
      alarmId: 'ALARM-99',
      triggeredBy: 'manager@example.com',
      issuedAt: 1_700_000_000_200,
    });
    expect(mockClient.publish).toHaveBeenCalledWith(
      MQTT_TOPICS.gateUnlock,
      JSON.stringify({
        siteId: APP_CONFIG.CURRENT_SITE_ID,
        alarmId: 'ALARM-99',
        triggeredBy: 'manager@example.com',
        action: 'UNLOCK_ALL',
        issuedAt: 1_700_000_000_200,
      }),
      { qos: 1, retain: false },
      expect.any(Function),
    );

    // Empty retained-clear message on evacuation topic should be ignored cleanly.
    mockClient.emit('message', MQTT_TOPICS.evacuation, Buffer.from('', 'utf8'));
    expect(onEvacuationMessage).not.toHaveBeenCalled();

    mockClient.emit(
      'message',
      MQTT_TOPICS.evacuation,
      Buffer.from(JSON.stringify({ alarmId: 'ALARM-99', message: 'Go' })),
    );
    expect(onEvacuationMessage).toHaveBeenCalledWith({
      alarmId: 'ALARM-99',
      message: 'Go',
    });
  });

  test('classifies broker errors into DNS / refused / ATS / unreachable hints', () => {
    expect(getMqttErrorHint('getaddrinfo ENOTFOUND broker.local')).toMatch(
      /^DNS/u,
    );
    expect(getMqttErrorHint('connect failed', 'ECONNREFUSED')).toMatch(
      /^Connection refused/u,
    );
    expect(
      getMqttErrorHint(
        'The resource could not be loaded because the App Transport Security policy requires a secure connection',
      ),
    ).toMatch(/ATS/u);
    expect(getMqttErrorHint('connack timeout')).toMatch(/^Unreachable/u);
    expect(getMqttErrorHint('something odd')).toMatch(/^Unrecognized/u);
  });

  test('logs resolved broker URL and clientId on connect start and errors in dev while redacting credentials', async () => {
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    const onStatusChange = jest.fn();
    await connectMQTT({
      clientIdSeed: 'user-error',
      onStatusChange,
      onEvacuationMessage: jest.fn(),
    });

    const expectedClientId = `gatepass-${APP_CONFIG.MQTT_PROJECT_ID}-user-error`;
    const connectLine = logSpy.mock.calls
      .map(call => String(call[0]))
      .find(text => text.startsWith('[MQTT][connect]'));
    expect(connectLine).toContain(`broker=${APP_CONFIG.MQTT_BROKER_URL}`);
    expect(connectLine).toContain(`clientId=${expectedClientId}`);

    const error = Object.assign(
      new Error('connect ECONNREFUSED ws://admin:secret@10.0.2.2:8000/mqtt'),
      { code: 'ECONNREFUSED' },
    );
    mockClient.emit('error', error);

    const line = logSpy.mock.calls
      .map(call => String(call[0]))
      .find(text => text.startsWith('[MQTT][error]'));
    expect(line).toContain(`broker=${APP_CONFIG.MQTT_BROKER_URL}`);
    expect(line).toContain(`clientId=${expectedClientId}`);
    expect(line).toContain('code=ECONNREFUSED');
    expect(line).toContain('hint=Connection refused');
    expect(line).not.toContain('secret');
    expect(onStatusChange).toHaveBeenCalledWith('error', error.message);
  });

  test('maps internal MQTT connection statuses to simplified UI indicator states', () => {
    expect(getMqttIndicatorState('connected')).toBe('connected');
    expect(getMqttIndicatorState('connecting')).toBe('reconnecting');
    expect(getMqttIndicatorState('reconnecting')).toBe('reconnecting');
    expect(getMqttIndicatorState('disconnected')).toBe('offline');
    expect(getMqttIndicatorState('error')).toBe('offline');
  });

  test('subscribes to safe topic at QoS 1 when onSafeMessage is provided and forwards valid payloads', async () => {
    const onSafeMessage = jest.fn();
    await connectMQTT({
      clientIdSeed: 'user-manager-safe',
      onStatusChange: jest.fn(),
      onEvacuationMessage: jest.fn(),
      onSafeMessage,
    });

    mockClient.connected = true;
    mockClient.emit('connect');

    expect(mockClient.subscribe).toHaveBeenCalledWith(
      MQTT_TOPICS.evacuation,
      { qos: 1 },
      expect.any(Function),
    );
    expect(mockClient.subscribe).toHaveBeenCalledWith(
      MQTT_TOPICS.safe,
      { qos: 1 },
      expect.any(Function),
    );

    mockClient.emit(
      'message',
      MQTT_TOPICS.safe,
      Buffer.from(
        JSON.stringify({ workerId: 'W001', time: 1_700_000_000_000 }),
        'utf8',
      ),
    );
    expect(onSafeMessage).toHaveBeenCalledWith({
      workerId: 'W001',
      time: 1_700_000_000_000,
    });

    // Empty or malformed payloads on the safe topic are ignored cleanly.
    onSafeMessage.mockClear();
    mockClient.emit('message', MQTT_TOPICS.safe, Buffer.from('', 'utf8'));
    mockClient.emit(
      'message',
      MQTT_TOPICS.safe,
      Buffer.from('not-json', 'utf8'),
    );
    expect(onSafeMessage).not.toHaveBeenCalled();

    // Reconnect restores both QoS 1 subscriptions.
    mockClient.subscribe.mockClear();
    mockClient.connected = false;
    mockClient.emit('offline');
    mockClient.connected = true;
    mockClient.emit('connect');
    expect(mockClient.subscribe).toHaveBeenCalledTimes(2);
    expect(mockClient.subscribe).toHaveBeenCalledWith(
      MQTT_TOPICS.safe,
      { qos: 1 },
      expect.any(Function),
    );
  });
});
