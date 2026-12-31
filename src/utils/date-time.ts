export type TimestampInput = string | number | Date;

const FALLBACK_TIME_ZONE = 'UTC';
const INVALID_DISPLAY_FALLBACK = '—';
const UNKNOWN_DAY_LABEL = 'Unknown date';

const validTimeZoneCache = new Map<string, boolean>();

/**
 * Returns the device's IANA time zone (e.g. `Asia/Colombo`), falling back
 * safely to `UTC` if `Intl.DateTimeFormat` cannot resolve one.
 */
export function getDeviceTimeZone(): string {
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (typeof resolved === 'string' && resolved.trim().length > 0) {
      return resolved.trim();
    }
  } catch {
    // Fallback below.
  }
  return FALLBACK_TIME_ZONE;
}

function isSupportedTimeZone(timeZone: string): boolean {
  const cached = validTimeZoneCache.get(timeZone);
  if (cached !== undefined) {
    return cached;
  }
  try {
    new Intl.DateTimeFormat('en-US', { timeZone }).format(new Date(0));
    validTimeZoneCache.set(timeZone, true);
    return true;
  } catch {
    validTimeZoneCache.set(timeZone, false);
    return false;
  }
}

function resolveTimeZone(timeZone?: string): string {
  const candidate = timeZone?.trim();
  if (candidate && isSupportedTimeZone(candidate)) {
    return candidate;
  }
  const deviceTz = getDeviceTimeZone();
  return isSupportedTimeZone(deviceTz) ? deviceTz : FALLBACK_TIME_ZONE;
}

/** Parses an ISO string, epoch ms number, or Date into a valid Date or null. */
export function parseTimestamp(input: TimestampInput): Date | null {
  if (input instanceof Date) {
    return Number.isFinite(input.getTime()) ? new Date(input.getTime()) : null;
  }
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) {
      return null;
    }
    const parsed = new Date(input);
    return Number.isFinite(parsed.getTime()) ? parsed : null;
  }
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) {
      return null;
    }
    const parsed = new Date(trimmed);
    return Number.isFinite(parsed.getTime()) ? parsed : null;
  }
  return null;
}

/**
 * Normalizes a timestamp input to a canonical UTC ISO-8601 string without
 * mutating the source value. Returns `null` for invalid inputs.
 */
export function toUtcIsoString(input: TimestampInput): string | null {
  const parsed = parseTimestamp(input);
  return parsed ? parsed.toISOString() : null;
}

/** Compares two timestamps newest-first in UTC epoch time (invalid values last). */
export function compareUtcTimestampsDesc(
  a: TimestampInput,
  b: TimestampInput,
): number {
  const aMs = parseTimestamp(a)?.getTime() ?? Number.NEGATIVE_INFINITY;
  const bMs = parseTimestamp(b)?.getTime() ?? Number.NEGATIVE_INFINITY;
  return bMs - aMs;
}

/** Formats a timestamp as a localized calendar date in `timeZone` (or device local). */
export function formatLocalDate(
  iso: TimestampInput,
  timeZone?: string,
): string {
  const date = parseTimestamp(iso);
  if (!date) {
    return INVALID_DISPLAY_FALLBACK;
  }

  try {
    return new Intl.DateTimeFormat(undefined, {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      timeZone: resolveTimeZone(timeZone),
    }).format(date);
  } catch {
    return INVALID_DISPLAY_FALLBACK;
  }
}

/** Formats a timestamp as a localized time string in `timeZone` (or device local). */
export function formatLocalTime(
  iso: TimestampInput,
  timeZone?: string,
): string {
  const date = parseTimestamp(iso);
  if (!date) {
    return INVALID_DISPLAY_FALLBACK;
  }

  try {
    return new Intl.DateTimeFormat(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      timeZone: resolveTimeZone(timeZone),
    }).format(date);
  } catch {
    return INVALID_DISPLAY_FALLBACK;
  }
}

/**
 * Formats a UTC ISO-8601 (or epoch) timestamp as a localized date and time
 * separated by `·` (e.g. `31 Dec 2026 · 17:36:00`).
 */
export function formatLocalDateTime(
  iso: TimestampInput,
  timeZone?: string,
): string {
  const date = parseTimestamp(iso);
  if (!date) {
    return INVALID_DISPLAY_FALLBACK;
  }
  return `${formatLocalDate(date, timeZone)} · ${formatLocalTime(
    date,
    timeZone,
  )}`;
}

/**
 * Returns a canonical `YYYY-MM-DD` day bucket key in the target time zone so
 * grouping stays accurate across midnight boundaries and DST transitions.
 * Returns an empty string for invalid timestamps.
 */
export function getDayBucketKey(
  iso: TimestampInput,
  timeZone?: string,
): string {
  const date = parseTimestamp(iso);
  if (!date) {
    return '';
  }

  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      timeZone: resolveTimeZone(timeZone),
    }).formatToParts(date);

    let year = '';
    let month = '';
    let day = '';
    for (const part of parts) {
      if (part.type === 'year') {
        year = part.value;
      } else if (part.type === 'month') {
        month = part.value;
      } else if (part.type === 'day') {
        day = part.value;
      }
    }

    if (year && month && day) {
      return `${year.padStart(4, '0')}-${month.padStart(2, '0')}-${day.padStart(
        2,
        '0',
      )}`;
    }
  } catch {
    // Fall through to UTC date fallback.
  }

  return date.toISOString().slice(0, 10);
}

/**
 * Shifts a `YYYY-MM-DD` bucket key by `deltaDays` using pure calendar math
 * (immune to 23-hour / 25-hour DST days).
 */
export function shiftDayBucketKey(
  bucketKey: string,
  deltaDays: number,
): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(bucketKey);
  if (!match) {
    return '';
  }
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const day = Number(match[3]);
  const shifted = new Date(Date.UTC(year, monthIndex, day + deltaDays));
  return shifted.toISOString().slice(0, 10);
}

/**
 * Returns `'Today'`, `'Yesterday'`, or a localized date string for `iso`
 * relative to `referenceNowIso` in the target time zone.
 */
export function formatDayGroupLabel(
  iso: TimestampInput,
  referenceNowIso: TimestampInput,
  timeZone?: string,
): string {
  const itemKey = getDayBucketKey(iso, timeZone);
  if (!itemKey) {
    return UNKNOWN_DAY_LABEL;
  }

  const todayKey = getDayBucketKey(referenceNowIso, timeZone);
  if (todayKey) {
    if (itemKey === todayKey) {
      return 'Today';
    }
    if (itemKey === shiftDayBucketKey(todayKey, -1)) {
      return 'Yesterday';
    }
  }

  return formatLocalDate(iso, timeZone);
}

/**
 * Checks whether `iso` falls within the inclusive `[today - (days - 1), today]`
 * calendar window in `timeZone`.
 */
export function isWithinRecentDayWindow(
  iso: TimestampInput,
  referenceNowIso: TimestampInput,
  days: number,
  timeZone?: string,
): boolean {
  const itemKey = getDayBucketKey(iso, timeZone);
  const todayKey = getDayBucketKey(referenceNowIso, timeZone);
  if (!itemKey || !todayKey || days < 1) {
    return false;
  }
  const startKey = shiftDayBucketKey(todayKey, -(days - 1));
  return itemKey >= startKey && itemKey <= todayKey;
}
