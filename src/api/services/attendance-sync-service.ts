import { findCachedProfileByWorkerId } from '../../db';
import { useGateStore } from '../../store/use-gate-store';
import { ActivityLogEntry, RawAttendancePayload } from '../../types/gatepass';
import {
  isAttendanceWorkerId,
  publishAttendance,
  publishAttendanceFeed,
  subscribeToAttendance,
} from './mqtt-service';

const MAX_PENDING_SCANS = 200;
/** Tolerated clock difference between the scanning and receiving phones. */
const MAX_CLOCK_SKEW_MS = 5 * 60_000;

interface PendingScan {
  entry: ActivityLogEntry;
  publish: (entry: ActivityLogEntry) => Promise<void>;
}

/** Messages not yet accepted by the broker. In memory only. */
let pendingScans: PendingScan[] = [];

/**
 * Sends waiting scans, oldest first. They go back in the queue if the broker
 * is unreachable; receivers ignore repeats by entry ID.
 */
export async function flushPendingAttendance(): Promise<void> {
  const batch = pendingScans;
  pendingScans = [];
  await Promise.all(
    batch.map(scan =>
      scan.publish(scan.entry).catch(() => {
        pendingScans = [...pendingScans, scan].slice(-MAX_PENDING_SCANS);
      }),
    ),
  );
}

/** Tells the scanned worker's phone and the other managers about a scan. */
export function shareAttendanceEntry(entry: ActivityLogEntry): Promise<void> {
  if (!isAttendanceWorkerId(entry.workerId)) {
    return Promise.resolve();
  }
  pendingScans = [
    ...pendingScans,
    { entry, publish: publishAttendance },
    { entry, publish: publishAttendanceFeed },
  ].slice(-MAX_PENDING_SCANS);
  return flushPendingAttendance();
}

/** Returns null unless the message is a valid scan. */
export function parseAttendanceEntry(
  payload: RawAttendancePayload,
  now: number = Date.now(),
): ActivityLogEntry | null {
  const { id, workerId, siteId, action, timestamp } = payload;
  if (
    typeof id !== 'string' ||
    !id ||
    typeof workerId !== 'string' ||
    !isAttendanceWorkerId(workerId) ||
    typeof siteId !== 'string' ||
    !siteId ||
    (action !== 'CHECK_IN' && action !== 'CHECK_OUT') ||
    typeof timestamp !== 'number' ||
    !Number.isFinite(timestamp) ||
    timestamp <= 0 ||
    timestamp > now + MAX_CLOCK_SKEW_MS
  ) {
    return null;
  }
  return {
    id,
    workerId,
    workerName: findCachedProfileByWorkerId(workerId)?.name,
    siteId,
    action,
    timestamp,
    result: 'ALLOWED',
  };
}

/** Returns null unless the message is a valid scan of `workerId`. */
export function parseAttendancePayload(
  payload: RawAttendancePayload,
  workerId: string,
  now: number = Date.now(),
): ActivityLogEntry | null {
  const entry = parseAttendanceEntry(payload, now);
  return entry?.workerId === workerId ? entry : null;
}

/** Applies scans of this worker, made on a manager's phone, as they arrive. */
export function listenForOwnAttendance(workerId: string): () => void {
  return subscribeToAttendance(workerId, payload => {
    const entry = parseAttendancePayload(payload, workerId);
    if (entry) {
      useGateStore.getState().receiveAttendanceEntries([entry]);
    }
  });
}

export function resetAttendanceSyncForTests(): void {
  pendingScans = [];
}
