import AsyncStorage from '@react-native-async-storage/async-storage';
import mqtt from 'mqtt';
import { createMarkSafePayload } from '../src/api/services/mqtt-service';
import {
  ALARM_STORAGE_KEY,
  DEFAULT_ALARM_MESSAGE,
  flushAlarmDatabaseWrites,
  useAlarmStore,
} from '../src/store/use-alarm-store';
import {
  evacuationHistoryRepository,
  resetDatabaseForTests,
} from '../src/db';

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

const initialState = {
  activeAlarm: null,
  alarmQueue: [],
  seenAlarmIds: [],
  confirmedAlarms: [],
  markedSafeWorkers: [],
  isManagerEvacuationActive: false,
  lastProcessedSequence: null,
  lastProcessedIssuedAt: null,
  lastClearedAt: null,
  lastGuardDecision: null,
  guardDecisions: [],
  mqttStatus: 'disconnected' as const,
  mqttError: null,
  markSafeStatus: 'idle' as const,
  markSafeError: null,
  lastSafeConfirmedAt: null,
};

describe('useAlarmStore', () => {
  beforeEach(() => {
    jest.mocked(AsyncStorage.getItem).mockReset().mockResolvedValue(null);
    jest.mocked(AsyncStorage.setItem).mockReset().mockResolvedValue(undefined);
    useAlarmStore.setState(initialState);
    jest.mocked(AsyncStorage.setItem).mockClear();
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

  test('rejects out-of-order / stale alarms using sequence numbers', () => {
    const store = useAlarmStore.getState();
    expect(
      store.receiveAlarm(
        { alarmId: 'ALARM-10', message: 'Current', sequence: 10, issuedAt: 5_000 },
        5_000,
      ),
    ).toBe('activated');

    // Older sequence and equal sequence with different alarmId must be rejected.
    expect(
      useAlarmStore.getState().receiveAlarm(
        { alarmId: 'ALARM-09', message: 'Older', sequence: 9, issuedAt: 6_000 },
        6_000,
      ),
    ).toBe('stale');
    expect(
      useAlarmStore.getState().receiveAlarm(
        { alarmId: 'ALARM-10B', message: 'Same seq', sequence: 10, issuedAt: 6_000 },
        6_000,
      ),
    ).toBe('stale');

    expect(useAlarmStore.getState().activeAlarm?.alarmId).toBe('ALARM-10');
    expect(useAlarmStore.getState().alarmQueue).toEqual([]);

    // Strictly newer sequence is accepted and queued.
    expect(
      useAlarmStore.getState().receiveAlarm(
        { alarmId: 'ALARM-11', message: 'Newer', sequence: 11, issuedAt: 7_000 },
        7_000,
      ),
    ).toBe('queued');
    expect(useAlarmStore.getState().lastProcessedSequence).toBe(11);
  });

  test('rejects older issuedAt timestamps and prevents reopening a cleared evacuation', () => {
    expect(
      useAlarmStore.getState().receiveAlarm(
        { alarmId: 'ALARM-A', message: 'First', issuedAt: 10_000 },
        10_000,
      ),
    ).toBe('activated');

    // Older timestamp than active alarm is rejected.
    expect(
      useAlarmStore.getState().receiveAlarm(
        { alarmId: 'ALARM-OLD', message: 'Delayed', issuedAt: 9_000 },
        10_500,
      ),
    ).toBe('stale');
    expect(useAlarmStore.getState().alarmQueue).toEqual([]);

    // Clear the evacuation at t=12_000 via incoming CLEARED event.
    expect(
      useAlarmStore.getState().receiveAlarm(
        { alarmId: 'ALARM-A', status: 'CLEARED', issuedAt: 12_000 },
        12_000,
      ),
    ).toBe('cleared');
    expect(useAlarmStore.getState().activeAlarm).toBeNull();
    expect(useAlarmStore.getState().lastClearedAt).toBe(12_000);

    // A stale active alarm issued before or at clear time cannot reopen it.
    expect(
      useAlarmStore.getState().receiveAlarm(
        { alarmId: 'ALARM-REPLAY', message: 'Old', issuedAt: 11_500 },
        13_000,
      ),
    ).toBe('stale');
    expect(useAlarmStore.getState().activeAlarm).toBeNull();

    // A genuinely newer alarm after clear activates normally.
    expect(
      useAlarmStore.getState().receiveAlarm(
        { alarmId: 'ALARM-NEW', message: 'New emergency', issuedAt: 15_000 },
        15_000,
      ),
    ).toBe('activated');
    expect(useAlarmStore.getState().activeAlarm?.alarmId).toBe('ALARM-NEW');
  });

  test('persists active/seen alarm state in AsyncStorage and deduplicates after rehydration', async () => {
    useAlarmStore.getState().receiveAlarm(
      {
        alarmId: 'ALARM-PERSIST',
        message: 'Persisted alarm',
        sequence: 3,
        issuedAt: 20_000,
      },
      20_000,
    );

    expect(AsyncStorage.setItem).toHaveBeenCalledWith(
      ALARM_STORAGE_KEY,
      expect.stringContaining('ALARM-PERSIST'),
    );
    const savedPayload = jest
      .mocked(AsyncStorage.setItem)
      .mock.calls.at(-1)?.[1];
    expect(savedPayload).toBeTruthy();

    // Simulate app restart: wipe in-memory state, then rehydrate from AsyncStorage.
    useAlarmStore.setState(initialState);
    jest
      .mocked(AsyncStorage.getItem)
      .mockResolvedValueOnce(savedPayload ?? null);

    await useAlarmStore.persist.rehydrate();

    expect(useAlarmStore.getState().activeAlarm?.alarmId).toBe('ALARM-PERSIST');
    expect(useAlarmStore.getState().seenAlarmIds).toContain('ALARM-PERSIST');
    expect(useAlarmStore.getState().lastProcessedSequence).toBe(3);

    // Retained redelivery after restart is ignored as duplicate.
    expect(
      useAlarmStore.getState().receiveAlarm(
        {
          alarmId: 'ALARM-PERSIST',
          message: 'Persisted alarm',
          sequence: 3,
          issuedAt: 20_000,
        },
        25_000,
      ),
    ).toBe('duplicate');

    // Older sequence after restart is rejected as stale.
    expect(
      useAlarmStore.getState().receiveAlarm(
        {
          alarmId: 'ALARM-OLD-SEQ',
          message: 'Old seq',
          sequence: 2,
          issuedAt: 25_000,
        },
        25_000,
      ),
    ).toBe('stale');
  });

  test('records, deduplicates, and orders live Marked as Safe reports from MQTT', () => {
    expect(useAlarmStore.getState().receiveSafeReport({})).toBe(false);
    expect(useAlarmStore.getState().receiveSafeReport({ workerId: '  ' })).toBe(
      false,
    );

    expect(
      useAlarmStore
        .getState()
        .receiveSafeReport({ workerId: ' W001 ', time: 1_000 }),
    ).toBe(true);
    expect(
      useAlarmStore
        .getState()
        .receiveSafeReport({ workerId: 'W002', time: 2_000 }),
    ).toBe(true);
    expect(
      useAlarmStore.getState().receiveSafeReport({
        workerId: 'W099',
        workerName: 'Nadia Khan',
        timestamp: 1_500,
      }),
    ).toBe(true);

    expect(useAlarmStore.getState().markedSafeWorkers).toEqual([
      { workerId: 'W002', workerName: 'Maya Silva', time: 2_000 },
      { workerId: 'W099', workerName: 'Nadia Khan', time: 1_500 },
      { workerId: 'W001', workerName: 'Alex Perera', time: 1_000 },
    ]);

    // Repeat report for W001 updates timestamp and moves to top without duplicating.
    expect(
      useAlarmStore
        .getState()
        .receiveSafeReport({ workerId: 'W001', time: 3_000 }),
    ).toBe(true);
    expect(useAlarmStore.getState().markedSafeWorkers).toEqual([
      { workerId: 'W001', workerName: 'Alex Perera', time: 3_000 },
      { workerId: 'W002', workerName: 'Maya Silva', time: 2_000 },
      { workerId: 'W099', workerName: 'Nadia Khan', time: 1_500 },
    ]);
  });

  test('tracks manager evacuation lock state and clears it along with safe reports on clearEvacuation', () => {
    useAlarmStore.getState().startManagerEvacuation();
    useAlarmStore
      .getState()
      .receiveSafeReport({ workerId: 'W001', time: 4_000 });
    expect(useAlarmStore.getState().isManagerEvacuationActive).toBe(true);
    expect(useAlarmStore.getState().markedSafeWorkers).toHaveLength(1);

    useAlarmStore.getState().clearEvacuation(5_000);
    expect(useAlarmStore.getState().isManagerEvacuationActive).toBe(false);
    expect(useAlarmStore.getState().markedSafeWorkers).toEqual([]);
    expect(useAlarmStore.getState().activeAlarm).toBeNull();
    expect(useAlarmStore.getState().lastClearedAt).toBe(5_000);
  });

  test('filters safe reports to active alarmId, deduplicates by alarmId + workerId, and restores from WatermelonDB across restarts', async () => {
    await resetDatabaseForTests();
    useAlarmStore.getState().resetAlarms();

    useAlarmStore.getState().receiveAlarm(
      { alarmId: 'EVAC-ACTIVE', message: 'Evacuate now', issuedAt: 10_000 },
      10_000,
    );

    // Safe report for a different alarmId is rejected.
    expect(
      useAlarmStore.getState().receiveSafeReport({
        alarmId: 'EVAC-STALE',
        workerId: 'W001',
        name: 'Alex Perera',
        timestamp: 10_500,
      }),
    ).toBe(false);
    expect(useAlarmStore.getState().markedSafeWorkers).toEqual([]);

    // Safe reports for active alarmId are accepted and deduplicated by alarmId + workerId.
    expect(
      useAlarmStore.getState().receiveSafeReport({
        alarmId: 'EVAC-ACTIVE',
        workerId: 'W001',
        name: 'Alex Perera',
        timestamp: 11_000,
      }),
    ).toBe(true);
    expect(
      useAlarmStore.getState().receiveSafeReport({
        alarmId: 'EVAC-ACTIVE',
        workerId: 'W001',
        name: 'Alex Perera',
        timestamp: 12_000,
      }),
    ).toBe(true);
    await flushAlarmDatabaseWrites();

    expect(useAlarmStore.getState().markedSafeWorkers).toEqual([
      {
        alarmId: 'EVAC-ACTIVE',
        workerId: 'W001',
        workerName: 'Alex Perera',
        time: 12_000,
      },
    ]);

    // Simulate cold app restart (wipe in-memory alarm store, hydrate from WatermelonDB).
    useAlarmStore.setState(initialState);
    await useAlarmStore.getState().hydrateFromDatabase();

    expect(useAlarmStore.getState().activeAlarm?.alarmId).toBe('EVAC-ACTIVE');
    expect(useAlarmStore.getState().markedSafeWorkers).toEqual([
      {
        alarmId: 'EVAC-ACTIVE',
        workerId: 'W001',
        workerName: 'Alex Perera',
        time: 12_000,
      },
    ]);

    // Ending evacuation clears active state while preserving safeWorkers in DB history.
    useAlarmStore.getState().clearEvacuation(15_000);
    await flushAlarmDatabaseWrites();

    const endedRecord = await evacuationHistoryRepository.findByAlarmId(
      'EVAC-ACTIVE',
    );
    expect(endedRecord).toMatchObject({
      alarmId: 'EVAC-ACTIVE',
      status: 'CLEARED',
      clearedAt: 15_000,
      safeWorkers: [
        {
          alarmId: 'EVAC-ACTIVE',
          workerId: 'W001',
          workerName: 'Alex Perera',
          time: 12_000,
        },
      ],
    });
  });

  test('logs ignored_duplicate and ignored_out_of_order reasons and skips DB writes for rejected alarms', async () => {
    await resetDatabaseForTests();
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});

    try {
      expect(
        useAlarmStore.getState().receiveAlarm(
          {
            alarmId: 'EVAC-GUARD-10',
            message: 'Primary evacuation',
            sequence: 10,
            issuedAt: 20_000,
          },
          20_000,
        ),
      ).toBe('activated');
      expect(useAlarmStore.getState().lastGuardDecision).toMatchObject({
        alarmId: 'EVAC-GUARD-10',
        reason: 'accepted',
        outcome: 'activated',
      });

      // Duplicate alarmId -> ignored_duplicate, no DB mutation or queue entry.
      expect(
        useAlarmStore.getState().receiveAlarm(
          {
            alarmId: 'EVAC-GUARD-10',
            message: 'Duplicate attempt',
            sequence: 11,
            issuedAt: 21_000,
          },
          21_000,
        ),
      ).toBe('duplicate');
      expect(useAlarmStore.getState().lastGuardDecision).toMatchObject({
        alarmId: 'EVAC-GUARD-10',
        reason: 'ignored_duplicate',
        outcome: 'duplicate',
      });
      expect(logSpy).toHaveBeenCalledWith(
        expect.stringContaining('decision=ignored_duplicate'),
      );

      // Out-of-order by older sequence -> ignored_out_of_order, no DB entry created.
      expect(
        useAlarmStore.getState().receiveAlarm(
          {
            alarmId: 'EVAC-GUARD-09',
            message: 'Older sequence',
            sequence: 9,
            issuedAt: 22_000,
          },
          22_000,
        ),
      ).toBe('stale');
      expect(useAlarmStore.getState().lastGuardDecision).toMatchObject({
        alarmId: 'EVAC-GUARD-09',
        reason: 'ignored_out_of_order',
        outcome: 'stale',
      });
      expect(logSpy).toHaveBeenCalledWith(
        expect.stringContaining('decision=ignored_out_of_order'),
      );

      // Out-of-order by older issuedAt (when sequence is missing) -> ignored_out_of_order.
      expect(
        useAlarmStore.getState().receiveAlarm(
          {
            alarmId: 'EVAC-GUARD-OLD-TS',
            message: 'Older timestamp without sequence',
            issuedAt: 19_000,
          },
          23_000,
        ),
      ).toBe('stale');
      expect(useAlarmStore.getState().lastGuardDecision).toMatchObject({
        alarmId: 'EVAC-GUARD-OLD-TS',
        reason: 'ignored_out_of_order',
        outcome: 'stale',
      });

      await flushAlarmDatabaseWrites();

      expect(useAlarmStore.getState().activeAlarm?.alarmId).toBe(
        'EVAC-GUARD-10',
      );
      expect(useAlarmStore.getState().alarmQueue).toEqual([]);
      expect(
        await evacuationHistoryRepository.findByAlarmId('EVAC-GUARD-09'),
      ).toBeNull();
      expect(
        await evacuationHistoryRepository.findByAlarmId('EVAC-GUARD-OLD-TS'),
      ).toBeNull();

      // Newer valid alarm is accepted normally.
      expect(
        useAlarmStore.getState().receiveAlarm(
          {
            alarmId: 'EVAC-GUARD-11',
            message: 'Newer valid evacuation',
            sequence: 11,
            issuedAt: 25_000,
          },
          25_000,
        ),
      ).toBe('queued');
      expect(useAlarmStore.getState().lastGuardDecision).toMatchObject({
        alarmId: 'EVAC-GUARD-11',
        reason: 'accepted',
        outcome: 'queued',
      });
    } finally {
      logSpy.mockRestore();
    }
  });
});
