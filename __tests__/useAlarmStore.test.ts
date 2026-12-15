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

describe('useAlarmStore & MQTT emergency logic', () => {
  beforeEach(() => {
    useAlarmStore.getState().resetAlarms();
    useAlarmStore.getState().setMqttStatus('disconnected', null);
  });

  test('activates valid incoming alarm', () => {
    const outcome = useAlarmStore
      .getState()
      .receiveAlarm(
        { alarmId: 'ALARM001', message: 'Emergency evacuation' },
        1000,
      );

    expect(outcome).toBe('activated');
    expect(useAlarmStore.getState().activeAlarm).toEqual({
      alarmId: 'ALARM001',
      message: 'Emergency evacuation',
      receivedAt: 1000,
    });
  });

  test('ignores duplicate alarmId messages', () => {
    const first = useAlarmStore
      .getState()
      .receiveAlarm(
        { alarmId: 'ALARM001', message: 'Emergency evacuation' },
        1000,
      );
    const duplicate = useAlarmStore
      .getState()
      .receiveAlarm(
        { alarmId: 'ALARM001', message: 'Emergency evacuation' },
        2000,
      );

    expect(first).toBe('activated');
    expect(duplicate).toBe('duplicate');
    expect(useAlarmStore.getState().alarmQueue).toHaveLength(0);
    expect(useAlarmStore.getState().seenAlarmIds).toEqual(['ALARM001']);
  });

  test('queues a second distinct alarm and promotes it after broker confirmation', () => {
    useAlarmStore
      .getState()
      .receiveAlarm({ alarmId: 'ALARM001', message: 'First alarm' }, 1000);
    const secondOutcome = useAlarmStore
      .getState()
      .receiveAlarm({ alarmId: 'ALARM002', message: 'Second alarm' }, 2000);

    expect(secondOutcome).toBe('queued');
    expect(useAlarmStore.getState().activeAlarm?.alarmId).toBe('ALARM001');
    expect(useAlarmStore.getState().alarmQueue).toHaveLength(1);

    // Should not advance before broker confirms Mark Safe
    useAlarmStore.getState().advanceAlarmQueue();
    expect(useAlarmStore.getState().activeAlarm?.alarmId).toBe('ALARM001');

    // Confirm Mark Safe, then advance queue
    useAlarmStore.getState().setMarkSafePublishing();
    useAlarmStore.getState().setMarkSafeConfirmed('W001', 3000);
    useAlarmStore.getState().advanceAlarmQueue();

    expect(useAlarmStore.getState().activeAlarm?.alarmId).toBe('ALARM002');
    expect(useAlarmStore.getState().alarmQueue).toHaveLength(0);
    expect(useAlarmStore.getState().markSafeStatus).toBe('idle');
    expect(useAlarmStore.getState().confirmedAlarms).toHaveLength(1);
  });

  test('creates exact Mark Safe payload shape', () => {
    const payload = createMarkSafePayload('W001', 1_700_000_000_000);
    expect(payload).toEqual({
      workerId: 'W001',
      time: 1_700_000_000_000,
    });
  });

  test('tracks MQTT disconnection and reconnection statuses', () => {
    useAlarmStore.getState().setMqttStatus('connected');
    expect(useAlarmStore.getState().mqttStatus).toBe('connected');

    useAlarmStore.getState().setMqttStatus('reconnecting', 'Network dropped');
    expect(useAlarmStore.getState().mqttStatus).toBe('reconnecting');
    expect(useAlarmStore.getState().mqttError).toBe('Network dropped');

    useAlarmStore.getState().setMqttStatus('connected', null);
    expect(useAlarmStore.getState().mqttStatus).toBe('connected');
    expect(useAlarmStore.getState().mqttError).toBeNull();
  });

  test('accepts numeric alarmId and missing message instead of dropping the alarm', () => {
    const outcome = useAlarmStore.getState().receiveAlarm({ alarmId: 7 }, 1000);

    expect(outcome).toBe('activated');
    expect(useAlarmStore.getState().activeAlarm).toEqual({
      alarmId: '7',
      message: DEFAULT_ALARM_MESSAGE,
      receivedAt: 1000,
    });
    // "7" and 7 are the same alarm
    expect(useAlarmStore.getState().receiveAlarm({ alarmId: '7' })).toBe(
      'duplicate',
    );
  });

  test('rejects alarms without an alarmId', () => {
    expect(useAlarmStore.getState().receiveAlarm({ message: 'No id' })).toBe(
      'invalid',
    );
    expect(useAlarmStore.getState().activeAlarm).toBeNull();
  });
});
