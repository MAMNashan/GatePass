import {
  ActivityDaySection,
  ActivityFilterCriteria,
  ActivitySyncStatus,
} from '../../types/activity';
import { ActivityLogEntry } from '../../types/gatepass';
import {
  compareUtcTimestampsDesc,
  formatDayGroupLabel,
  getDayBucketKey,
  isWithinRecentDayWindow,
  TimestampInput,
  toUtcIsoString,
} from '../../utils/date-time';

/** Returns whether an activity entry is still pending offline sync. */
export function resolveActivitySyncStatus(
  entryId: string,
  pendingEntryIds: ReadonlySet<string>,
): ActivitySyncStatus {
  return pendingEntryIds.has(entryId) ? 'PENDING' : 'SYNCED';
}

/** Extracts sorted unique non-empty site IDs present in an activity feed. */
export function extractAvailableSites(
  entries: readonly ActivityLogEntry[],
): string[] {
  const sites = new Set<string>();
  for (const entry of entries) {
    const trimmed = entry.siteId.trim();
    if (trimmed) {
      sites.add(trimmed);
    }
  }
  return [...sites].sort((a, b) => a.localeCompare(b));
}

/**
 * Filters check-in/out entries by event type (`ALL` / `CHECK_IN` / `CHECK_OUT`),
 * site ID (`ALL` or exact site), and timezone-safe date window
 * (`ALL` / `TODAY` / `LAST_7_DAYS`).
 */
export function filterActivityEntries(
  entries: readonly ActivityLogEntry[],
  criteria: ActivityFilterCriteria,
  now: TimestampInput = Date.now(),
  timeZone?: string,
): ActivityLogEntry[] {
  const referenceIso = toUtcIsoString(now) ?? new Date().toISOString();
  const todayBucket = getDayBucketKey(referenceIso, timeZone);

  return entries.filter(entry => {
    if (criteria.action !== 'ALL' && entry.action !== criteria.action) {
      return false;
    }

    if (
      criteria.siteId !== 'ALL' &&
      entry.siteId.trim().toUpperCase() !== criteria.siteId.trim().toUpperCase()
    ) {
      return false;
    }

    const entryIso = toUtcIsoString(entry.timestamp);
    if (!entryIso) {
      return criteria.dateRange === 'ALL';
    }

    if (criteria.dateRange === 'TODAY') {
      return getDayBucketKey(entryIso, timeZone) === todayBucket;
    }

    if (criteria.dateRange === 'LAST_7_DAYS') {
      return isWithinRecentDayWindow(entryIso, referenceIso, 7, timeZone);
    }

    return true;
  });
}

/**
 * Groups activity log entries chronologically by local calendar day in `timeZone`
 * (`Today`, `Yesterday`, or formatted date), ordered newest day and newest event first,
 * without mutating source entries.
 */
export function groupActivityEntriesByDay(
  entries: readonly ActivityLogEntry[],
  now: TimestampInput = Date.now(),
  timeZone?: string,
): ActivityDaySection[] {
  if (entries.length === 0) {
    return [];
  }

  const referenceIso = toUtcIsoString(now) ?? new Date().toISOString();
  const sorted = [...entries].sort((a, b) =>
    compareUtcTimestampsDesc(a.timestamp, b.timestamp),
  );
  const sections: ActivityDaySection[] = [];

  for (const entry of sorted) {
    const entryIso = toUtcIsoString(entry.timestamp) ?? '';
    const dateKey = getDayBucketKey(entryIso, timeZone) || 'invalid';
    const title = formatDayGroupLabel(entryIso, referenceIso, timeZone);

    const previous = sections[sections.length - 1];
    if (previous && previous.dateKey === dateKey) {
      previous.data.push(entry);
    } else {
      sections.push({
        title,
        dateKey,
        data: [entry],
      });
    }
  }

  return sections;
}
