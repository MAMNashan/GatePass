import mqtt from 'mqtt';
import { createMarkSafePayload } from '../src/api/services/mqtt-service';
import {
  DEFAULT_ALARM_MESSAGE,
  useAlarmStore,
} from '../src/store/use-alarm-store';

jest.mock('mqtt', () => ({
  __esModule: true,
  default: {
    connect: jest.fn(),
  },
}));

const initialState = {
  activeAlarm: null,
  alarmQueue: [],
  seenAlarmIds: [],
  confirmedAlarms: [],
  mqttStatus: 'disconnected' as const,
  mqttError: null,
  markSafeStatus: 'idle' as const,
  markSafeError: null,
  lastSafeConfirmedAt: null,
};

describe('useAlarmStore', () => {
  beforeEach(() => {
    useAlarmStore.setState(initialState);
    jest.mocked(mqtt.connect).mockReset();
  });

  test('starts with no alarm, no errors, and a disconnected MQTT status', () => {
    expect(useAlarmStore.getState()).toMatchObject(initialState);
  });

  test('activates a trimmed alarm and uses the safe default for a blank message', () => {
    const outcome = useAlarmStore
      .getState()
      .receiveAlarm({ alarmId: ' ALARM001 ', message: '  ' }, 1_000);

    expect(outcome).toBe('activated');
    expect(useAlarmStore.getState().activeAlarm).toEqual({
      alarmId: 'ALARM001',
      message: DEFAULT_ALARM_MESSAGE,
      receivedAt: 1_000,
    });
    expect(useAlarmStore.getState().seenAlarmIds).toEqual(['ALARM001']);
    expect(useAlarmStore.getState().markSafeStatus).toBe('idle');
  });

  test.each([
    ['missing id', {}],
    ['empty id', { alarmId: '' }],
    ['whitespace id', { alarmId: ' \t ' }],
    ['non-finite numeric id', { alarmId: Number.POSITIVE_INFINITY }],
    ['object id', { alarmId: { id: 'ALARM001' } }],
  ])('does not change alarm state for a %s', (_case, raw) => {
    expect(useAlarmStore.getState().receiveAlarm(raw, 1_000)).toBe('invalid');
    expect(useAlarmStore.getState()).toMatchObject(initialState);
  });

  test('normalizes numeric ids and treats the normalized id as a duplicate', () => {
    expect(useAlarmStore.getState().receiveAlarm({ alarmId: 7 }, 1_000)).toBe(
      'activated',
    );
    expect(
      useAlarmStore
        .getState()
        .receiveAlarm({ alarmId: ' 7 ', message: 'Another message' }, 2_000),
    ).toBe('duplicate');

    expect(useAlarmStore.getState().activeAlarm).toEqual({
      alarmId: '7',
      message: DEFAULT_ALARM_MESSAGE,
      receivedAt: 1_000,
    });
    expect(useAlarmStore.getState().alarmQueue).toEqual([]);
    expect(useAlarmStore.getState().seenAlarmIds).toEqual(['7']);
  });

  test('queues distinct alarms in FIFO order and promotes them only after confirmation', () => {
    const store = useAlarmStore.getState();
    expect(
      store.receiveAlarm({ alarmId: 'ALARM001', message: 'First' }, 1_000),
    ).toBe('activated');
    expect(
      store.receiveAlarm({ alarmId: 'ALARM002', message: 'Second' }, 2_000),
    ).toBe('queued');
    expect(
      store.receiveAlarm({ alarmId: 'ALARM003', message: 'Third' }, 3_000),
    ).toBe('queued');
    expect(
      useAlarmStore
        .getState()
        .receiveAlarm({ alarmId: ' ALARM002 ', message: 'Duplicate' }, 4_000),
    ).toBe('duplicate');

    expect(useAlarmStore.getState().activeAlarm?.alarmId).toBe('ALARM001');
    expect(useAlarmStore.getState().alarmQueue).toEqual([
      { alarmId: 'ALARM002', message: 'Second', receivedAt: 2_000 },
      { alarmId: 'ALARM003', message: 'Third', receivedAt: 3_000 },
    ]);

    useAlarmStore.getState().advanceAlarmQueue();
    expect(useAlarmStore.getState().activeAlarm?.alarmId).toBe('ALARM001');
    expect(useAlarmStore.getState().alarmQueue).toHaveLength(2);

    useAlarmStore.getState().setMarkSafeConfirmed('W001', 5_000);
    useAlarmStore.getState().advanceAlarmQueue();
    expect(useAlarmStore.getState().activeAlarm?.alarmId).toBe('ALARM002');
    expect(
      useAlarmStore.getState().alarmQueue.map(alarm => alarm.alarmId),
    ).toEqual(['ALARM003']);
    expect(useAlarmStore.getState()).toMatchObject({
      markSafeStatus: 'idle',
      markSafeError: null,
      lastSafeConfirmedAt: null,
    });

    useAlarmStore.getState().setMarkSafeConfirmed('W001', 6_000);
    useAlarmStore.getState().advanceAlarmQueue();
    expect(useAlarmStore.getState().activeAlarm?.alarmId).toBe('ALARM003');
    expect(useAlarmStore.getState().alarmQueue).toEqual([]);
    expect(useAlarmStore.getState().confirmedAlarms).toEqual([
      { alarmId: 'ALARM002', workerId: 'W001', time: 6_000 },
      { alarmId: 'ALARM001', workerId: 'W001', time: 5_000 },
    ]);
  });

  test('dismissing the final confirmed alarm clears its active confirmation timestamp', () => {
    useAlarmStore.getState().receiveAlarm({ alarmId: 'ALARM001' }, 1_000);
    useAlarmStore.getState().setMarkSafeConfirmed('W001', 2_000);

    expect(useAlarmStore.getState().lastSafeConfirmedAt).toBe(2_000);
    useAlarmStore.getState().advanceAlarmQueue();

    expect(useAlarmStore.getState()).toMatchObject({
      activeAlarm: null,
      alarmQueue: [],
      markSafeStatus: 'idle',
      markSafeError: null,
      lastSafeConfirmedAt: null,
    });
    expect(useAlarmStore.getState().confirmedAlarms).toEqual([
      { alarmId: 'ALARM001', workerId: 'W001', time: 2_000 },
    ]);
  });

  test('tracks MQTT errors and clears them when a new status has no error', () => {
    useAlarmStore.getState().setMqttStatus('connecting');
    expect(useAlarmStore.getState()).toMatchObject({
      mqttStatus: 'connecting',
      mqttError: null,
    });

    useAlarmStore.getState().setMqttStatus('error', 'Broker unavailable');
    expect(useAlarmStore.getState()).toMatchObject({
      mqttStatus: 'error',
      mqttError: 'Broker unavailable',
    });

    useAlarmStore.getState().setMqttStatus('connected');
    expect(useAlarmStore.getState()).toMatchObject({
      mqttStatus: 'connected',
      mqttError: null,
    });
  });

  test('clears mark-safe errors on retry and records a confirmed response', () => {
    useAlarmStore.getState().receiveAlarm({ alarmId: 'ALARM001' }, 1_000);
    useAlarmStore.getState().setMarkSafeFailed('Publish failed');
    expect(useAlarmStore.getState()).toMatchObject({
      markSafeStatus: 'failed',
      markSafeError: 'Publish failed',
    });

    useAlarmStore.getState().setMarkSafePublishing();
    expect(useAlarmStore.getState()).toMatchObject({
      markSafeStatus: 'publishing',
      markSafeError: null,
    });

    useAlarmStore.getState().setMarkSafeConfirmed('W001', 2_000);
    expect(useAlarmStore.getState()).toMatchObject({
      markSafeStatus: 'confirmed',
      markSafeError: null,
      lastSafeConfirmedAt: 2_000,
      confirmedAlarms: [{ alarmId: 'ALARM001', workerId: 'W001', time: 2_000 }],
    });
  });

  test('reset clears alarms and mark-safe state without changing MQTT status', () => {
    useAlarmStore.getState().receiveAlarm({ alarmId: 'ALARM001' }, 1_000);
    useAlarmStore.getState().receiveAlarm({ alarmId: 'ALARM002' }, 2_000);
    useAlarmStore.getState().setMarkSafeFailed('Publish failed');
    useAlarmStore.getState().setMqttStatus('error', 'Broker unavailable');
    useAlarmStore.getState().resetAlarms();

    expect(useAlarmStore.getState()).toMatchObject({
      ...initialState,
      mqttStatus: 'error',
      mqttError: 'Broker unavailable',
    });
    expect(useAlarmStore.getState().receiveAlarm({ alarmId: 'ALARM001' })).toBe(
      'activated',
    );
  });

  test('creates the exact Mark Safe payload expected by the broker', () => {
    expect(createMarkSafePayload('W001', 1_700_000_000_000)).toEqual({
      workerId: 'W001',
      time: 1_700_000_000_000,
    });
  });
});
