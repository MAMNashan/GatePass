import { useGateStore } from '../../store/use-gate-store';
import { useSiteOccupancyStore } from '../../store/use-site-occupancy-store';
import {
  ActivityLogEntry,
  RawSiteOccupancy,
  SiteOccupancy,
} from '../../types/gatepass';
import {
  countOccupancy,
  summarizeAttendance,
} from '../../utils/attendance-summary';
import { publishSiteOccupancy, subscribeToSiteOccupancy } from './mqtt-service';

/** Tolerated clock difference between the scanning and receiving phones. */
const MAX_CLOCK_SKEW_MS = 5 * 60_000;

let lastClearedAt = 0;

/** Seeded demo history, which every phone creates for itself. */
export function isSampleEntry(entry: ActivityLogEntry): boolean {
  return entry.id.startsWith('seed-');
}

/**
 * Totals from this phone's log, or null if it has never recorded a scan: a
 * freshly installed manager phone must not reset everyone to zero.
 */
export function buildSiteOccupancy(
  now: number = Date.now(),
): SiteOccupancy | null {
  const { activityLog, attendanceByWorker } = useGateStore.getState();
  const latestScan = activityLog.find(entry => !isSampleEntry(entry));
  const asOf = Math.max(latestScan?.timestamp ?? 0, lastClearedAt);
  if (asOf === 0) {
    return null;
  }

  const countedAt = Math.max(now, asOf);
  const totals = countOccupancy(
    summarizeAttendance({
      entries: activityLog,
      roster: [],
      attendanceByWorker,
      now: countedAt,
    }),
  );
  return { ...totals, asOf, countedAt };
}

/**
 * Manager phones: publishes the totals now and after every attendance change.
 * Totals rather than +1/-1 steps, so a missed or repeated message cannot leave
 * a wrong count behind. Returns a function that stops sharing.
 */
export function shareSiteOccupancy(): () => void {
  let lastShared = '';

  const share = () => {
    const occupancy = buildSiteOccupancy();
    if (!occupancy) {
      return;
    }
    const { onSite, checkedInToday, asOf } = occupancy;
    const key = `${onSite}:${checkedInToday}:${asOf}`;
    if (key === lastShared) {
      return;
    }
    lastShared = key;
    // Also kept here, for a worker who signs in on this same phone.
    useSiteOccupancyStore.getState().receiveOccupancy(occupancy);
    // On failure, sharing restarts with fresh totals after the reconnect.
    publishSiteOccupancy(occupancy).catch(() => undefined);
  };

  share();
  return useGateStore.subscribe((state, previous) => {
    if (
      state.activityLog === previous.activityLog &&
      state.attendanceByWorker === previous.attendanceByWorker
    ) {
      return;
    }
    if (state.activityLog.length === 0 && previous.activityLog.length > 0) {
      lastClearedAt = Date.now();
    }
    share();
  });
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

/** Keeps only the known numeric fields; anything else is dropped. */
export function parseSiteOccupancy(
  payload: RawSiteOccupancy,
  now: number = Date.now(),
): SiteOccupancy | null {
  const { onSite, checkedInToday, asOf, countedAt } = payload;
  if (
    !isCount(onSite) ||
    !isCount(checkedInToday) ||
    !isCount(asOf) ||
    !isCount(countedAt) ||
    asOf > countedAt ||
    countedAt > now + MAX_CLOCK_SKEW_MS
  ) {
    return null;
  }
  return { onSite, checkedInToday, asOf, countedAt };
}

/** Worker phones: follows the site totals sent by the manager's phone. */
export function listenForSiteOccupancy(): () => void {
  return subscribeToSiteOccupancy(payload => {
    const occupancy = parseSiteOccupancy(payload);
    if (occupancy) {
      useSiteOccupancyStore.getState().receiveOccupancy(occupancy);
    }
  });
}

export function resetSiteOccupancyForTests(): void {
  lastClearedAt = 0;
  useSiteOccupancyStore.getState().resetOccupancy();
}
