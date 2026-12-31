import {
  filterActivityEntries,
  groupActivityEntriesByDay,
} from '../src/api/services/activity-log-service';
import { formatAttendanceNotificationContent } from '../src/api/services/attendance-notification-dispatch';
import { groupNotificationsByDay } from '../src/api/services/notification-centre-service';
import { ActivityLogEntry } from '../src/types/gatepass';
import { AppNotification } from '../src/types/notification';
import {
  compareUtcTimestampsDesc,
  formatDayGroupLabel,
  formatLocalDate,
  formatLocalDateTime,
  formatLocalTime,
  getDayBucketKey,
  getDeviceTimeZone,
  isWithinRecentDayWindow,
  shiftDayBucketKey,
  toUtcIsoString,
} from '../src/utils/date-time';

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => undefined),
    removeItem: jest.fn(async () => undefined),
  },
}));

describe('W3-09 date-time utility (time-zone-safe formatting & bucketing)', () => {
  test('resolves device time zone safely and handles Intl fallback', () => {
    const tz = getDeviceTimeZone();
    expect(typeof tz).toBe('string');
    expect(tz.length).toBeGreaterThan(0);

    const spy = jest
      .spyOn(Intl, 'DateTimeFormat')
      .mockImplementationOnce(() => {
        throw new Error('Intl unavailable');
      });
    expect(getDeviceTimeZone()).toBe('UTC');
    spy.mockRestore();
  });

  test('renders distinct local times, date-times, and day buckets for the same UTC ISO across UTC, Asia/Colombo, and America/New_York', () => {
    // 2026-12-31 20:15:30 UTC:
    // - UTC:              2026-12-31 20:15:30
    // - Asia/Colombo:     2027-01-01 01:45:30 (+05:30, crosses New Year midnight!)
    // - America/New_York: 2026-12-31 15:15:30 (-05:00)
    const utcIso = '2026-12-31T20:15:30.000Z';

    expect(getDayBucketKey(utcIso, 'UTC')).toBe('2026-12-31');
    expect(getDayBucketKey(utcIso, 'Asia/Colombo')).toBe('2027-01-01');
    expect(getDayBucketKey(utcIso, 'America/New_York')).toBe('2026-12-31');

    const utcTime = formatLocalTime(utcIso, 'UTC');
    const colomboTime = formatLocalTime(utcIso, 'Asia/Colombo');
    const nyTime = formatLocalTime(utcIso, 'America/New_York');

    expect(utcTime).not.toBe(colomboTime);
    expect(utcTime).not.toBe(nyTime);
    expect(colomboTime).not.toBe(nyTime);
    expect(colomboTime).toContain('45:30');
    expect(utcTime).toContain('15:30');
    expect(nyTime).toContain('15:30');

    const colomboDateTime = formatLocalDateTime(utcIso, 'Asia/Colombo');
    const nyDateTime = formatLocalDateTime(utcIso, 'America/New_York');
    expect(colomboDateTime).toContain('2027');
    expect(colomboDateTime).toContain(' · ');
    expect(nyDateTime).toContain('2026');
    expect(nyDateTime).toContain(' · ');
  });

  test('computes Today, Yesterday, and formatted date labels accurately across midnight rollover and DST boundaries', () => {
    // Reference now: 2027-01-01 00:30:00 UTC
    // - UTC:              2027-01-01 00:30
    // - Asia/Colombo:     2027-01-01 06:00
    // - America/New_York: 2026-12-31 19:30
    const referenceNowIso = '2027-01-01T00:30:00.000Z';
    const eventIso = '2026-12-31T20:15:30.000Z';
    const olderIso = '2026-12-20T12:00:00.000Z';

    expect(formatDayGroupLabel(eventIso, referenceNowIso, 'Asia/Colombo')).toBe(
      'Today',
    );
    expect(formatDayGroupLabel(eventIso, referenceNowIso, 'UTC')).toBe(
      'Yesterday',
    );
    expect(
      formatDayGroupLabel(eventIso, referenceNowIso, 'America/New_York'),
    ).toBe('Today');
    expect(formatDayGroupLabel(olderIso, referenceNowIso, 'UTC')).toBe(
      formatLocalDate(olderIso, 'UTC'),
    );

    // DST fall-back day in America/New_York (2026-11-01 is 25 hours long).
    // 2026-11-02 00:15 EST = 2026-11-02T05:15:00Z
    // 2026-11-01 00:30 EDT = 2026-11-01T04:30:00Z (24h 45m earlier -> still Yesterday!)
    expect(
      formatDayGroupLabel(
        '2026-11-01T04:30:00.000Z',
        '2026-11-02T05:15:00.000Z',
        'America/New_York',
      ),
    ).toBe('Yesterday');

    // DST spring-forward day in America/New_York (2026-03-08 is 23 hours long).
    // 2026-03-09 00:15 EDT = 2026-03-09T04:15:00Z
    // 2026-03-08 00:30 EST = 2026-03-08T05:30:00Z (22h 45m earlier -> Yesterday!)
    expect(
      formatDayGroupLabel(
        '2026-03-08T05:30:00.000Z',
        '2026-03-09T04:15:00.000Z',
        'America/New_York',
      ),
    ).toBe('Yesterday');

    expect(shiftDayBucketKey('2026-03-01', -1)).toBe('2026-02-28');
    expect(
      isWithinRecentDayWindow(
        '2026-12-25T10:00:00.000Z',
        '2026-12-31T10:00:00.000Z',
        7,
        'UTC',
      ),
    ).toBe(true);
    expect(
      isWithinRecentDayWindow(
        '2026-12-24T10:00:00.000Z',
        '2026-12-31T10:00:00.000Z',
        7,
        'UTC',
      ),
    ).toBe(false);
  });

  test('handles invalid timestamps and invalid time zones gracefully without throwing', () => {
    expect(toUtcIsoString('not-a-timestamp')).toBeNull();
    expect(toUtcIsoString('')).toBeNull();
    expect(toUtcIsoString(Number.NaN)).toBeNull();

    expect(formatLocalDateTime('not-a-timestamp', 'UTC')).toBe('—');
    expect(formatLocalTime('', 'Asia/Colombo')).toBe('—');
    expect(getDayBucketKey('malformed', 'UTC')).toBe('');
    expect(
      formatDayGroupLabel('malformed', '2026-12-31T12:00:00.000Z', 'UTC'),
    ).toBe('Unknown date');

    // Invalid timeZone falls back gracefully instead of throwing RangeError.
    expect(() =>
      formatLocalDateTime('2026-12-31T12:00:00.000Z', 'Mars/Olympus'),
    ).not.toThrow();

    // Valid timestamps sort newest-first in UTC; invalid sort last.
    const sorted = [
      'invalid',
      '2026-12-30T08:00:00.000Z',
      '2026-12-31T08:00:00.000Z',
    ].sort(compareUtcTimestampsDesc);
    expect(sorted).toEqual([
      '2026-12-31T08:00:00.000Z',
      '2026-12-30T08:00:00.000Z',
      'invalid',
    ]);
  });
});

describe('W3-09 multi-timezone integration (Activity Log, Notification Centre, Attendance Dispatch)', () => {
  const referenceNowIso = '2027-01-01T00:30:00.000Z';
  const lateDec31Ms = Date.parse('2026-12-31T20:15:30.000Z');
  const earlyDec31Ms = Date.parse('2026-12-31T09:00:00.000Z');

  test('groups and filters Activity Log entries accurately per time zone without mutating input', () => {
    const entries: ActivityLogEntry[] = [
      {
        id: 'early',
        workerId: 'W001',
        workerName: 'Alex Perera',
        siteId: 'SITE-1',
        action: 'CHECK_IN',
        timestamp: earlyDec31Ms,
        result: 'ALLOWED',
      },
      {
        id: 'late',
        workerId: 'W001',
        workerName: 'Alex Perera',
        siteId: 'SITE-1',
        action: 'CHECK_OUT',
        timestamp: lateDec31Ms,
        result: 'ALLOWED',
      },
    ];
    const originalOrder = entries.map(e => e.id);

    // In Asia/Colombo (+05:30), `late` is 2027-01-01 (Today) and `early` is 2026-12-31 (Yesterday).
    const colomboSections = groupActivityEntriesByDay(
      entries,
      referenceNowIso,
      'Asia/Colombo',
    );
    expect(colomboSections.map(s => [s.title, s.dateKey])).toEqual([
      ['Today', '2027-01-01'],
      ['Yesterday', '2026-12-31'],
    ]);

    // In UTC, both events happened on 2026-12-31 (Yesterday relative to 2027-01-01T00:30Z).
    const utcSections = groupActivityEntriesByDay(
      entries,
      referenceNowIso,
      'UTC',
    );
    expect(utcSections.map(s => [s.title, s.dateKey])).toEqual([
      ['Yesterday', '2026-12-31'],
    ]);

    // In America/New_York (-05:00), referenceNow is still 2026-12-31 19:30 -> both are Today!
    const nyToday = filterActivityEntries(
      entries,
      { action: 'ALL', siteId: 'ALL', dateRange: 'TODAY' },
      referenceNowIso,
      'America/New_York',
    );
    expect(nyToday.map(e => e.id)).toEqual(['early', 'late']);

    const colomboToday = filterActivityEntries(
      entries,
      { action: 'ALL', siteId: 'ALL', dateRange: 'TODAY' },
      referenceNowIso,
      'Asia/Colombo',
    );
    expect(colomboToday.map(e => e.id)).toEqual(['late']);

    // Original input array was never mutated.
    expect(entries.map(e => e.id)).toEqual(originalOrder);
  });

  test('groups Notification Centre items per time zone across midnight boundaries', () => {
    const notifications: AppNotification[] = [
      {
        id: 'n-late',
        title: 'Checked Out',
        body: 'Checked out at SITE-1',
        category: 'ATTENDANCE',
        siteId: 'SITE-1',
        timestamp: lateDec31Ms,
        read: false,
      },
      {
        id: 'n-early',
        title: 'Checked In',
        body: 'Checked in at SITE-1',
        category: 'ATTENDANCE',
        siteId: 'SITE-1',
        timestamp: earlyDec31Ms,
        read: true,
      },
    ];

    const colomboGroups = groupNotificationsByDay(
      notifications,
      referenceNowIso,
      'Asia/Colombo',
    );
    expect(colomboGroups.map(g => g.title)).toEqual(['Today', 'Yesterday']);

    const utcGroups = groupNotificationsByDay(
      notifications,
      referenceNowIso,
      'UTC',
    );
    expect(utcGroups.map(g => g.title)).toEqual(['Yesterday']);
  });

  test('formats attendance notification dispatch copy in target time zone', () => {
    const utcIso = '2026-12-31T20:15:30.000Z';
    const colomboCopy = formatAttendanceNotificationContent({
      action: 'CHECK_IN',
      siteId: 'SITE-1',
      timestamp: utcIso,
      timeZone: 'Asia/Colombo',
    });
    const nyCopy = formatAttendanceNotificationContent({
      action: 'CHECK_OUT',
      siteId: 'SITE-1',
      timestamp: utcIso,
      timeZone: 'America/New_York',
    });

    expect(colomboCopy.title).toBe('Checked In');
    expect(colomboCopy.message).toBe(
      `You were checked in at Central Operations Campus by Site Lead at ${formatLocalTime(
        utcIso,
        'Asia/Colombo',
      )}.`,
    );
    expect(nyCopy.title).toBe('Checked Out');
    expect(nyCopy.message).toBe(
      `You were checked out from Central Operations Campus by Site Lead at ${formatLocalTime(
        utcIso,
        'America/New_York',
      )}.`,
    );
    expect(colomboCopy.message).not.toBe(nyCopy.message);
  });
});
