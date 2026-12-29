import { act, renderHook } from '@testing-library/react-native';
import { parseAttendanceEntry } from '../src/api/services/attendance-sync-service';
import { APP_CONFIG } from '../src/constants/config';
import { resetDatabaseForTests } from '../src/db';
import { useGateScanner } from '../src/hooks/use-gate-scanner';
import {
  flushAlarmDatabaseWrites,
  useAlarmStore,
} from '../src/store/use-alarm-store';
import {
  flushGateDatabaseWrites,
  useGateStore,
} from '../src/store/use-gate-store';
import { ActivityLogEntry, AttendanceAction } from '../src/types/gatepass';
import { createQrPassPayload } from '../src/utils/qr-validator';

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
  default: { connect: jest.fn() },
}));

type Codes = Array<{ value?: string }>;
let mockReadCodes: (codes: Codes) => void = () => undefined;
jest.mock('react-native-vision-camera', () => ({
  Camera: { getCameraPermissionStatus: () => 'granted' },
  useCameraDevice: () => ({ id: 'back' }),
  useCameraPermission: () => ({
    hasPermission: true,
    requestPermission: jest.fn(async () => true),
  }),
  useCodeScanner: (config: { onCodeScanned: (codes: Codes) => void }) => {
    mockReadCodes = config.onCodeScanned;
    return config;
  },
}));

const START = 1_798_700_000_000;
const COOLDOWN = APP_CONFIG.SCAN_LOCK_DURATION_MS;
const gate = () => useGateStore.getState();
const actions = () => gate().activityLog.map(entry => entry.action);

function pass(workerId: string, issuedAt = START): string {
  return JSON.stringify(createQrPassPayload(workerId, 'SITE-1', issuedAt));
}

function scan(
  id: string,
  action: AttendanceAction,
  timestamp: number,
  workerId = 'W001',
): ActivityLogEntry {
  return {
    id,
    workerId,
    siteId: 'SITE-1',
    action,
    timestamp,
    result: 'ALLOWED',
  };
}

/** A scan from another manager's phone, as read from its message. */
function receive(entry: ActivityLogEntry) {
  const parsed = parseAttendanceEntry(JSON.parse(JSON.stringify(entry)));
  if (!parsed) {
    throw new Error('The message was rejected.');
  }
  gate().receiveAttendanceEntries([parsed]);
}

/** This phone's scanner, with the camera replaced by `readAt`. */
async function openScanner() {
  const { result } = await renderHook(() => useGateScanner(true));
  return {
    result,
    readAt: (offset: number, ...values: string[]) =>
      act(async () => {
        jest.setSystemTime(START + offset);
        mockReadCodes(values.map(value => ({ value })));
      }),
    checkManually: (workerId: string, action: AttendanceAction) =>
      act(async () =>
        result.current.submitManualCheck(
          { workerId, siteId: 'SITE-1' },
          action,
        ),
      ),
  };
}

beforeEach(async () => {
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
  await resetDatabaseForTests();
  jest.useFakeTimers({
    now: START,
    // The in-memory database needs these to finish its writes.
    doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'],
  });
  useGateStore.setState({
    attendanceByWorker: {},
    activityLog: [],
    usedPasses: {},
  });
  useAlarmStore.getState().resetAlarms();
});

afterEach(async () => {
  jest.useRealTimers();
  await flushGateDatabaseWrites();
  await flushAlarmDatabaseWrites();
  jest.restoreAllMocks();
});

describe('camera scans', () => {
  test('a pass counts once, however often the camera reads it', async () => {
    const scanner = await openScanner();
    await scanner.readAt(0, pass('W001'), pass('W001'));
    await scanner.readAt(100, pass('W001'));
    expect(actions()).toEqual(['CHECK_IN']);
    const accepted = scanner.result.current.scanFeedback;

    // Still ignored after the cooldown, so it does not replace the result.
    await scanner.readAt(COOLDOWN + 200, pass('W001'));
    expect(actions()).toEqual(['CHECK_IN']);
    expect(scanner.result.current.scanFeedback).toBe(accepted);
  });

  test('a used pass is refused after the scanner is reset', async () => {
    const scanner = await openScanner();
    await scanner.readAt(0, pass('W001'));
    await act(async () => scanner.result.current.handleScanAgain());
    await scanner.readAt(100, pass('W001'));
    expect(actions()).toEqual(['CHECK_IN']);
    expect(scanner.result.current.scanFeedback).toMatchObject({
      status: 'DENIED',
      reason: 'Pass already used. Wait for the QR to refresh.',
    });
  });

  test('a worker is ignored until out of view for the whole cooldown', async () => {
    const scanner = await openScanner();
    await scanner.readAt(0, pass('W001'));

    // A new pass from the same phone, while the next worker is let straight in.
    await scanner.readAt(10, pass('W001', START + 1), pass('W002'));
    expect(gate().activityLog.map(entry => entry.workerId)).toEqual([
      'W002',
      'W001',
    ]);

    // Each sighting restarts the cooldown.
    const lastSeen = 10 + COOLDOWN - 1;
    await scanner.readAt(lastSeen, pass('W001', START + 2));
    await scanner.readAt(lastSeen + COOLDOWN - 1, pass('W001', START + 3));
    expect(gate().getWorkerStatus('W001')).toBe('CHECKED_IN');

    await scanner.readAt(lastSeen + 2 * COOLDOWN - 1, pass('W001', START + 4));
    expect(gate().getWorkerStatus('W001')).toBe('CHECKED_OUT');
    expect(gate().getWorkerStatus('W002')).toBe('CHECKED_IN');
  });
});

describe('scans from other phones', () => {
  test('a repeated scan ID is ignored, even with different contents', () => {
    receive(scan('a', 'CHECK_IN', START));
    const { activityLog } = gate();
    receive(scan('a', 'CHECK_IN', START));
    receive(scan('a', 'CHECK_OUT', START + 1_000));
    expect(gate().activityLog).toBe(activityLog);
    expect(gate().getWorkerStatus('W001')).toBe('CHECKED_IN');
  });

  test('this phone’s own scan coming back changes nothing', () => {
    const own = gate().recordAccessScan(
      createQrPassPayload('W001', 'SITE-1'),
      START,
    );
    receive(own);
    expect(gate().activityLog).toEqual([own]);
    expect(gate().getWorkerStatus('W001')).toBe('CHECKED_IN');
  });

  test('every arrival order ends in the same log and status', () => {
    const scans = [
      scan('a', 'CHECK_IN', START),
      scan('b', 'CHECK_OUT', START + 1),
      scan('c', 'CHECK_IN', START + 2),
      // Same moment as `c`, so only the ID can settle the order.
      scan('d', 'CHECK_OUT', START + 2, 'W002'),
    ];
    const orders = (rest: ActivityLogEntry[]): ActivityLogEntry[][] =>
      rest.length === 0
        ? [[]]
        : rest.flatMap(first =>
            orders(rest.filter(item => item !== first)).map(others => [
              first,
              ...others,
            ]),
          );
    expect(orders(scans)).toHaveLength(24);
    for (const order of orders(scans)) {
      useGateStore.setState({ attendanceByWorker: {}, activityLog: [] });
      order.forEach(receive);
      expect(gate().activityLog.map(entry => entry.id)).toEqual([
        'd',
        'c',
        'b',
        'a',
      ]);
      expect(gate().attendanceByWorker).toEqual({
        W001: 'CHECKED_IN',
        W002: 'CHECKED_OUT',
      });
    }
  });
});

describe('two managers', () => {
  test('a late Check in is refused instead of checking the worker out', async () => {
    const managerB = await openScanner();
    // Manager B's list still offers Check in when A's scan arrives.
    await act(async () => receive(scan('from-a', 'CHECK_IN', START - 50)));
    await managerB.checkManually('W001', 'CHECK_IN');

    expect(managerB.result.current.scanFeedback).toMatchObject({
      status: 'DENIED',
      workerId: 'W001',
      reason: 'Already checked in.',
    });
    expect(gate().activityLog.map(entry => entry.id)).toEqual(['from-a']);
    expect(gate().getWorkerStatus('W001')).toBe('CHECKED_IN');

    // The same protection the other way round.
    await act(async () => receive(scan('out-a', 'CHECK_OUT', START)));
    await managerB.checkManually('W001', 'CHECK_OUT');
    expect(managerB.result.current.scanFeedback?.reason).toBe(
      'Already checked out.',
    );
    expect(gate().getWorkerStatus('W001')).toBe('CHECKED_OUT');
  });

  test.each([
    ['before', -1_000],
    ['after', 1_000],
  ])(
    'a check-in made by A %s B’s own keeps the worker on site',
    async (_when, offset) => {
      const managerB = await openScanner();
      await managerB.checkManually('W001', 'CHECK_IN');
      await act(async () => {
        receive(scan('from-a', 'CHECK_IN', START + offset));
        receive(scan('from-a', 'CHECK_IN', START + offset));
      });
      expect(actions()).toEqual(['CHECK_IN', 'CHECK_IN']);
      expect(gate().getWorkerStatus('W001')).toBe('CHECKED_IN');
    },
  );
});

describe('alarm order', () => {
  test.each([
    ['the same alarm again', { alarmId: 'NOW', sequence: 11 }, 'duplicate'],
    ['an equal sequence', { alarmId: 'NEW', sequence: 10 }, 'stale'],
    ['a lower sequence', { alarmId: 'NEW', sequence: 9 }, 'stale'],
    [
      'a lower sequence with a later time',
      { alarmId: 'NEW', sequence: 9, issuedAt: START + 9_000 },
      'stale',
    ],
    [
      'an earlier time without a sequence',
      { alarmId: 'NEW', issuedAt: START - 1 },
      'stale',
    ],
    [
      'a higher sequence from a slow clock',
      { alarmId: 'NEW', sequence: 11, issuedAt: START - 9_000 },
      'queued',
    ],
    [
      'an old all-clear',
      { alarmId: 'NOW', sequence: 9, status: 'CLEARED' },
      'stale',
    ],
  ])('%s', (_name, message, outcome) => {
    const { receiveAlarm } = useAlarmStore.getState();
    receiveAlarm({ alarmId: 'NOW', sequence: 10, issuedAt: START });
    expect(receiveAlarm(message)).toBe(outcome);
    expect(useAlarmStore.getState().activeAlarm?.alarmId).toBe('NOW');
    expect(useAlarmStore.getState().alarmQueue).toHaveLength(
      outcome === 'queued' ? 1 : 0,
    );
  });
});
