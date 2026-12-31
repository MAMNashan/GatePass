import {
  ActivityDaySection,
  ActivityFilterCriteria,
  ActivitySyncStatus,
} from '../../types/activity';
import { ActivityLogEntry } from '../../types/gatepass';
import { getDayStart } from '../../utils/attendance-summary';
import { formatDate } from '../../utils/date-formatter';

const DAY_MS = 86_400_000;
const SEVEN_DAYS_MS = 7 * DAY_MS;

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
 * site ID (`ALL` or exact site), and quick date window (`ALL` / `TODAY` / `LAST_7_DAYS`).
 */
export function filterActivityEntries(
  entries: readonly ActivityLogEntry[],
  criteria: ActivityFilterCriteria,
  now: number = Date.now(),
): ActivityLogEntry[] {
  const todayStart = getDayStart(now);
  const sevenDaysStart = todayStart - (SEVEN_DAYS_MS - DAY_MS);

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

    if (criteria.dateRange === 'TODAY') {
      return (
        entry.timestamp >= todayStart && entry.timestamp < todayStart + DAY_MS
      );
    }

    if (criteria.dateRange === 'LAST_7_DAYS') {
      return entry.timestamp >= sevenDaysStart;
    }

    return true;
  });
}

/**
 * Groups activity log entries chronologically by local calendar day,
 * ordered newest day first and newest event first within each section.
 */
export function groupActivityEntriesByDay(
  entries: readonly ActivityLogEntry[],
  now: number = Date.now(),
): ActivityDaySection[] {
  if (entries.length === 0) {
    return [];
  }

  const todayLabel = formatDate(now);
  const yesterdayLabel = formatDate(now - DAY_MS);
  const sorted = [...entries].sort((a, b) => b.timestamp - a.timestamp);
  const sections: ActivityDaySection[] = [];

  for (const entry of sorted) {
    const dayLabel = formatDate(entry.timestamp);
    const title =
      dayLabel === todayLabel
        ? 'Today'
        : dayLabel === yesterdayLabel
        ? 'Yesterday'
        : dayLabel;
    const dateKey = String(getDayStart(entry.timestamp));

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
