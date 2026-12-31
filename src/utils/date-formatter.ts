import {
  formatLocalDate,
  formatLocalDateTime,
  formatLocalTime,
  TimestampInput,
} from './date-time';

export function formatDate(
  timestamp: TimestampInput,
  timeZone?: string,
): string {
  return formatLocalDate(timestamp, timeZone);
}

export function formatTime(
  timestamp: TimestampInput,
  timeZone?: string,
): string {
  return formatLocalTime(timestamp, timeZone);
}

export function formatDateTime(
  timestamp: TimestampInput,
  timeZone?: string,
): string {
  return formatLocalDateTime(timestamp, timeZone);
}

export function getRemainingSeconds(
  expiresAt: number,
  now: number = Date.now(),
): number {
  const remainingMs = Math.max(0, expiresAt - now);
  return Math.ceil(remainingMs / 1000);
}

/** Formats a duration as whole hours and minutes, e.g. "2h 05m" or "45m". */
export function formatDuration(durationMs: number): string {
  const totalMinutes = Math.floor(Math.max(0, durationMs) / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0
    ? `${hours}h ${String(minutes).padStart(2, '0')}m`
    : `${minutes}m`;
}
