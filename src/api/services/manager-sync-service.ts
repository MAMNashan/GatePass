import {
  MAX_ACTIVITY_LOG_ENTRIES,
  useGateStore,
} from '../../store/use-gate-store';
import { ActivityLogEntry, RawAttendanceLog } from '../../types/gatepass';
import { parseAttendanceEntry } from './attendance-sync-service';
import {
  publishAttendanceLog,
  subscribeToAttendanceFeed,
  subscribeToAttendanceLog,
} from './mqtt-service';
import { isSampleEntry, shareSiteOccupancy } from './site-occupancy-service';

/** How long to wait for the retained log before sharing our own. */
export const LOG_WAIT_MS = 2_000;
/** Groups bursts of scans into one retained log message. */
export const LOG_PUBLISH_DELAY_MS = 500;

/** Set while connected: told about each log message after it is merged. */
let onLogMerged: ((isMissingOurScans: boolean) => void) | null = null;

/** Real scans that other phones will accept. Sample history stays local. */
function getSharedEntries(): ActivityLogEntry[] {
  return useGateStore
    .getState()
    .activityLog.filter(
      entry => !isSampleEntry(entry) && parseAttendanceEntry(entry) !== null,
    );
}

function getLogKey(entries: readonly ActivityLogEntry[]): string {
  return entries.map(entry => entry.id).join('|');
}

/** Drops invalid scans. Returns null when the message is not a log. */
export function parseAttendanceLog(
  payload: RawAttendanceLog,
  now: number = Date.now(),
): ActivityLogEntry[] | null {
  if (!Array.isArray(payload.entries)) {
    return null;
  }
  const rawEntries: unknown[] = payload.entries;
  return rawEntries
    .slice(0, MAX_ACTIVITY_LOG_ENTRIES)
    .map(raw =>
      typeof raw === 'object' && raw !== null
        ? parseAttendanceEntry(raw, now)
        : null,
    )
    .filter(entry => entry !== null);
}

/**
 * Manager phones: merges scans made on the other manager phones, live from the
 * feed and from the retained log. Workers must never call this.
 */
export function listenForSiteAttendance(): () => void {
  const { receiveAttendanceEntries } = useGateStore.getState();

  const stopFeed = subscribeToAttendanceFeed(payload => {
    const entry = parseAttendanceEntry(payload);
    if (entry) {
      receiveAttendanceEntries([entry]);
    }
  });
  const stopLog = subscribeToAttendanceLog(payload => {
    const entries = parseAttendanceLog(payload);
    if (!entries) {
      return;
    }
    receiveAttendanceEntries(entries);
    const sharedIds = new Set(entries.map(entry => entry.id));
    onLogMerged?.(getSharedEntries().some(entry => !sharedIds.has(entry.id)));
  });

  return () => {
    stopFeed();
    stopLog();
  };
}

/**
 * Manager phones, while connected: keeps the retained log and site totals up
 * to date. Waits for the retained log first, so a phone that was away merges
 * what it missed instead of publishing totals that are too low.
 */
export function shareSiteAttendance(): () => void {
  let stopOccupancy: (() => void) | null = null;
  let logTimer: ReturnType<typeof setTimeout> | null = null;
  let wasCleared = false;
  /** Contents of the retained log, when known. */
  let retainedKey: string | null = null;

  const publishLog = () => {
    logTimer = null;
    const entries = getSharedEntries();
    const key = getLogKey(entries);
    // Only a deliberate clear may replace the retained log with an empty one.
    if (key === retainedKey || (entries.length === 0 && !wasCleared)) {
      return;
    }
    wasCleared = false;
    retainedKey = key;
    // On failure, sharing starts over after the reconnect.
    publishAttendanceLog(entries).catch(() => undefined);
  };
  const scheduleLog = () => {
    logTimer = logTimer ?? setTimeout(publishLog, LOG_PUBLISH_DELAY_MS);
  };
  const begin = () => {
    clearTimeout(waitTimer);
    if (!stopOccupancy) {
      stopOccupancy = shareSiteOccupancy();
      scheduleLog();
    }
  };
  const waitTimer = setTimeout(begin, LOG_WAIT_MS);

  const handleLogMerged = (isMissingOurScans: boolean) => {
    retainedKey = isMissingOurScans ? null : getLogKey(getSharedEntries());
    begin();
    if (isMissingOurScans) {
      scheduleLog();
    }
  };
  onLogMerged = handleLogMerged;

  const stopWatching = useGateStore.subscribe((state, previous) => {
    if (state.activityLog === previous.activityLog) {
      return;
    }
    if (state.activityLog.length === 0) {
      wasCleared = true;
    }
    if (stopOccupancy) {
      scheduleLog();
    }
  });

  return () => {
    clearTimeout(waitTimer);
    if (logTimer) {
      clearTimeout(logTimer);
    }
    stopWatching();
    stopOccupancy?.();
    if (onLogMerged === handleLogMerged) {
      onLogMerged = null;
    }
  };
}
