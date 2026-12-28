import { ActivityLogEntry, AttendanceAction } from '../src/types/gatepass';
import {
  matchesAttendanceSearch,
  summarizeAttendance,
  summarizeWorkerDay,
} from '../src/utils/attendance-summary';
import { formatDuration } from '../src/utils/date-formatter';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const alex = { workerId: 'W001', name: 'Alex Perera', siteId: 'SITE-1' };
const maya = { workerId: 'W002', name: 'Maya Silva', siteId: 'SITE-1' };

function at(hour: number, minute = 0, day = 23): number {
  return new Date(2026, 11, day, hour, minute).getTime();
}

function scan(
  action: AttendanceAction,
  timestamp: number,
  workerId = 'W001',
): ActivityLogEntry {
  return {
    id: `${workerId}-${timestamp}-${action}`,
    workerId,
    siteId: 'SITE-1',
    action,
    timestamp,
    result: 'ALLOWED',
  };
}

function summarize(entries: ActivityLogEntry[], now: number) {
  // The store keeps the newest entry first.
  return summarizeWorkerDay({
    worker: alex,
    entries: [...entries].reverse(),
    now,
  });
}

describe('summarizeWorkerDay', () => {
  test('counts completed trips and adds the live session up to now', () => {
    const entries = [
      scan('CHECK_IN', at(8)),
      scan('CHECK_OUT', at(12)),
      scan('CHECK_IN', at(13)),
    ];
    const summary = summarize(entries, at(14, 30));

    expect(summary).toMatchObject({
      firstCheckInAt: at(8),
      lastCheckOutAt: at(12),
      tripCount: 1,
      totalDurationMs: 5 * HOUR + 30 * MINUTE,
      currentStatus: 'on_site',
      checkInCount: 2,
      checkOutCount: 1,
    });
    expect(
      summary.sessions.map(({ checkInAt, checkOutAt }) => [
        checkInAt,
        checkOutAt,
      ]),
    ).toEqual([
      [at(8), at(12)],
      [at(13), null],
    ]);
    expect(summarize(entries, at(15, 30)).totalDurationMs).toBe(
      6 * HOUR + 30 * MINUTE,
    );
  });

  test('stops counting once the worker has checked out', () => {
    const summary = summarize(
      [
        scan('CHECK_IN', at(8)),
        scan('CHECK_OUT', at(10)),
        scan('CHECK_IN', at(11)),
        scan('CHECK_OUT', at(12)),
      ],
      at(18),
    );
    expect(summary).toMatchObject({
      tripCount: 2,
      totalDurationMs: 3 * HOUR,
      currentStatus: 'checked_out',
    });
  });

  test('ignores earlier days when the worker has not arrived today', () => {
    expect(
      summarize(
        [scan('CHECK_IN', at(8, 0, 22)), scan('CHECK_OUT', at(17, 0, 22))],
        at(9),
      ),
    ).toMatchObject({
      firstCheckInAt: null,
      lastCheckOutAt: null,
      tripCount: 0,
      totalDurationMs: 0,
      currentStatus: 'not_arrived',
      sessions: [],
    });
  });

  test('counts only the hours after midnight for an overnight session', () => {
    expect(summarize([scan('CHECK_IN', at(22, 0, 22))], at(3))).toMatchObject({
      firstCheckInAt: at(22, 0, 22),
      totalDurationMs: 3 * HOUR,
      currentStatus: 'on_site',
      checkInCount: 0,
    });
  });

  test('does not invent hours when a scan is missing', () => {
    const missingCheckOut = summarize(
      [
        scan('CHECK_IN', at(8)),
        scan('CHECK_IN', at(10)),
        scan('CHECK_OUT', at(11)),
      ],
      at(12),
    );
    expect(missingCheckOut.tripCount).toBe(1);
    expect(missingCheckOut.totalDurationMs).toBe(HOUR);

    const missingCheckIn = summarize([scan('CHECK_OUT', at(9))], at(12));
    expect(missingCheckIn).toMatchObject({
      firstCheckInAt: null,
      lastCheckOutAt: at(9),
      tripCount: 0,
      totalDurationMs: 0,
      currentStatus: 'checked_out',
    });
  });

  test('ignores entries that belong to another worker', () => {
    expect(
      summarize([scan('CHECK_IN', at(8), 'W002')], at(9)).currentStatus,
    ).toBe('not_arrived');
  });
});

describe('summarizeAttendance', () => {
  test('merges the roster, the log and saved gate status', () => {
    const summaries = summarizeAttendance({
      entries: [scan('CHECK_IN', at(8), 'V900')],
      roster: [maya, alex],
      // Alex's check-in was trimmed from the capped log.
      attendanceByWorker: { W001: 'CHECKED_IN' },
      now: at(9),
    });
    expect(summaries.map(item => [item.workerId, item.currentStatus])).toEqual([
      ['W001', 'on_site'],
      ['W002', 'not_arrived'],
      ['V900', 'on_site'],
    ]);
  });
});

test('search matches name, worker ID and site in any case', () => {
  const target = { workerId: 'W001', workerName: 'Alex', siteId: 'SITE-2' };
  for (const query of ['', 'aLe', ' w001 ', 'site-2']) {
    expect(matchesAttendanceSearch(target, query)).toBe(true);
  }
  expect(matchesAttendanceSearch(target, 'maya')).toBe(false);
});

test('formats durations in hours and minutes', () => {
  expect(formatDuration(0)).toBe('0m');
  expect(formatDuration(45 * MINUTE)).toBe('45m');
  expect(formatDuration(2 * HOUR + 5 * MINUTE + 59_000)).toBe('2h 05m');
});
