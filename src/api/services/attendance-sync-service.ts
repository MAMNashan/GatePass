import { findCachedProfileByWorkerId } from '../../db';
import { useGateStore } from '../../store/use-gate-store';
import { ActivityLogEntry, RawAttendancePayload } from '../../types/gatepass';
import {
  isAttendanceWorkerId,
  publishAttendance,
  subscribeToAttendance,
} from './mqtt-service';

const MAX_PENDING_ENTRIES = 100;
/** Tolerated clock difference between the scanning and receiving phones. */
const MAX_CLOCK_SKEW_MS = 5 * 60_000;

/** Scans not yet accepted by the broker. In memory only. */
let pendingEntries: ActivityLogEntry[] = [];

/**
 * Sends waiting scans, oldest first. Entries go back in the queue if the
 * broker is unreachable; receivers ignore repeats by entry ID.
 */
export async function flushPendingAttendance(): Promise<void> {
  const batch = pendingEntries;
  pendingEntries = [];
  await Promise.all(
    batch.map(entry =>
      publishAttendance(entry).catch(() => {
        pendingEntries = [...pendingEntries, entry].slice(-MAX_PENDING_ENTRIES);
      }),
    ),
  );
}

/** Tells the scanned worker's own phone about an accepted scan. */
export function shareAttendanceEntry(entry: ActivityLogEntry): Promise<void> {
  if (!isAttendanceWorkerId(entry.workerId)) {
    return Promise.resolve();
  }
  pendingEntries = [...pendingEntries, entry].slice(-MAX_PENDING_ENTRIES);
  return flushPendingAttendance();
}

/** Returns null unless the message is a valid scan for `workerId`. */
export function parseAttendancePayload(
  payload: RawAttendancePayload,
  workerId: string,
  now: number = Date.now(),
): ActivityLogEntry | null {
  const { id, siteId, action, timestamp } = payload;
  if (
    payload.workerId !== workerId ||
    typeof id !== 'string' ||
    !id ||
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

/** Applies scans of this worker, made on a manager's phone, as they arrive. */
export function listenForOwnAttendance(workerId: string): () => void {
  return subscribeToAttendance(workerId, payload => {
    const entry = parseAttendancePayload(payload, workerId);
    if (entry) {
      useGateStore.getState().receiveAttendanceEntry(entry);
    }
  });
}

export function resetAttendanceSyncForTests(): void {
  pendingEntries = [];
}
