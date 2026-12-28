import { ActivityLogEntry, AttendanceStatus } from '../types/gatepass';

export type WorkerDayStatus = 'on_site' | 'checked_out' | 'not_arrived';

/** One check-in paired with the check-out that closed it. */
export interface AttendanceSession {
  id: string;
  /** Null when the matching check-in is missing from the saved log. */
  checkInAt: number | null;
  /** Null while on site, or when the check-out was never recorded. */
  checkOutAt: number | null;
  isActive: boolean;
  /** Time on site within the summarized day only. */
  durationMs: number;
}

export interface WorkerAttendanceSummary {
  workerId: string;
  workerName: string;
  siteId: string;
  /** May fall before `dayStart` when the worker stayed on site overnight. */
  firstCheckInAt: number | null;
  lastCheckOutAt: number | null;
  /** Completed check-in -> check-out cycles that ended during the day. */
  tripCount: number;
  totalDurationMs: number;
  currentStatus: WorkerDayStatus;
  /** Oldest first. */
  sessions: AttendanceSession[];
  checkInCount: number;
  checkOutCount: number;
  dayStart: number;
}

export interface AttendanceRosterEntry {
  workerId: string;
  name: string;
  siteId: string;
}

interface SummarizeWorkerParams {
  worker: AttendanceRosterEntry;
  /** This worker's entries. Other workers' entries are ignored. */
  entries: readonly ActivityLogEntry[];
  now: number;
  /**
   * Saved gate status. Keeps a worker "on site" even when their check-in has
   * been trimmed from the capped activity log.
   */
  attendanceStatus?: AttendanceStatus;
}

interface SummarizeAttendanceParams {
  entries: readonly ActivityLogEntry[];
  roster: readonly AttendanceRosterEntry[];
  attendanceByWorker: Readonly<Record<string, AttendanceStatus>>;
  now: number;
}

export function cleanWorkerName(name: string): string {
  return name.replace(' (Sample)', '');
}

export function getDayStart(timestamp: number): number {
  const date = new Date(timestamp);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

/** The log is stored newest first; reversing first keeps ties in scan order. */
function toChronological(
  entries: readonly ActivityLogEntry[],
): ActivityLogEntry[] {
  return [...entries].reverse().sort((a, b) => a.timestamp - b.timestamp);
}

/** Pairs scans into sessions, clipping durations to `dayStart`..`now`. */
function buildSessions(
  chronological: readonly ActivityLogEntry[],
  dayStart: number,
  now: number,
): AttendanceSession[] {
  const sessions: AttendanceSession[] = [];
  let open: ActivityLogEntry | null = null;

  const pushUnclosed = (entry: ActivityLogEntry, isActive: boolean) => {
    sessions.push({
      id: entry.id,
      checkInAt: entry.timestamp,
      checkOutAt: null,
      isActive,
      durationMs: isActive
        ? Math.max(0, now - Math.max(entry.timestamp, dayStart))
        : 0,
    });
  };

  for (const entry of chronological) {
    if (entry.action === 'CHECK_IN') {
      if (open) {
        // Missing check-out: the real duration is unknown, so count none.
        pushUnclosed(open, false);
      }
      open = entry;
      continue;
    }

    sessions.push({
      id: open?.id ?? entry.id,
      checkInAt: open?.timestamp ?? null,
      checkOutAt: entry.timestamp,
      isActive: false,
      durationMs: open
        ? Math.max(0, entry.timestamp - Math.max(open.timestamp, dayStart))
        : 0,
    });
    open = null;
  }

  if (open) {
    pushUnclosed(open, true);
  }

  return sessions.filter(
    session =>
      session.isActive ||
      (session.checkOutAt ?? session.checkInAt ?? 0) >= dayStart,
  );
}

/** Attendance metrics for one worker on the local day that contains `now`. */
export function summarizeWorkerDay({
  worker,
  entries,
  now,
  attendanceStatus,
}: SummarizeWorkerParams): WorkerAttendanceSummary {
  const dayStart = getDayStart(now);
  const chronological = toChronological(
    entries.filter(
      entry => entry.workerId === worker.workerId && entry.timestamp <= now,
    ),
  );
  const sessions = buildSessions(chronological, dayStart, now);
  const todayEntries = chronological.filter(
    entry => entry.timestamp >= dayStart,
  );
  const checkInCount = todayEntries.filter(
    entry => entry.action === 'CHECK_IN',
  ).length;

  const isOnSite =
    attendanceStatus === 'CHECKED_IN' ||
    sessions.some(session => session.isActive);

  let firstCheckInAt: number | null = null;
  let lastCheckOutAt: number | null = null;
  let tripCount = 0;
  let totalDurationMs = 0;
  for (const session of sessions) {
    firstCheckInAt = firstCheckInAt ?? session.checkInAt;
    lastCheckOutAt = session.checkOutAt ?? lastCheckOutAt;
    totalDurationMs += session.durationMs;
    if (session.checkInAt !== null && session.checkOutAt !== null) {
      tripCount += 1;
    }
  }

  return {
    workerId: worker.workerId,
    workerName: cleanWorkerName(worker.name),
    siteId: chronological[chronological.length - 1]?.siteId ?? worker.siteId,
    firstCheckInAt,
    lastCheckOutAt,
    tripCount,
    totalDurationMs,
    currentStatus: isOnSite
      ? 'on_site'
      : sessions.length > 0
      ? 'checked_out'
      : 'not_arrived',
    sessions,
    checkInCount,
    checkOutCount: todayEntries.length - checkInCount,
    dayStart,
  };
}

/**
 * Site-wide summaries: every rostered worker, plus anyone else seen in the
 * log or gate status (e.g. a visitor). Sorted by name. Manager use only.
 */
export function summarizeAttendance({
  entries,
  roster,
  attendanceByWorker,
  now,
}: SummarizeAttendanceParams): WorkerAttendanceSummary[] {
  const entriesByWorker = new Map<string, ActivityLogEntry[]>();
  for (const entry of entries) {
    const existing = entriesByWorker.get(entry.workerId);
    if (existing) {
      existing.push(entry);
    } else {
      entriesByWorker.set(entry.workerId, [entry]);
    }
  }

  const workers = new Map(roster.map(worker => [worker.workerId, worker]));
  const seenIds = [
    ...entriesByWorker.keys(),
    ...Object.keys(attendanceByWorker),
  ];
  for (const workerId of seenIds) {
    if (!workers.has(workerId)) {
      const history = entriesByWorker.get(workerId) ?? [];
      workers.set(workerId, {
        workerId,
        name: history.find(entry => entry.workerName)?.workerName ?? workerId,
        siteId: history[0]?.siteId ?? '',
      });
    }
  }

  return [...workers.values()]
    .map(worker =>
      summarizeWorkerDay({
        worker,
        entries: entriesByWorker.get(worker.workerId) ?? [],
        now,
        attendanceStatus: attendanceByWorker[worker.workerId],
      }),
    )
    .sort((a, b) => a.workerName.localeCompare(b.workerName));
}

/** Headcounts behind the "On site now" and "Today" cards. */
export function countOccupancy(summaries: readonly WorkerAttendanceSummary[]): {
  onSite: number;
  checkedInToday: number;
} {
  return {
    onSite: summaries.filter(item => item.currentStatus === 'on_site').length,
    checkedInToday: summaries.filter(item => item.checkInCount > 0).length,
  };
}

/** Case-insensitive match on worker name, worker ID or site. */
export function matchesAttendanceSearch(
  target: { workerId: string; workerName?: string; siteId: string },
  query: string,
): boolean {
  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    return true;
  }
  return [target.workerName ?? '', target.workerId, target.siteId].some(value =>
    value.toLowerCase().includes(normalized),
  );
}
