import { MarkedSafeEntry } from '../types/gatepass';
import { WorkerAttendanceSummary } from './attendance-summary';

export interface EvacuationHeadcount {
  /** Everyone checked in at the site, those not yet safe first. */
  onSite: Array<{ worker: WorkerAttendanceSummary; isSafe: boolean }>;
  /** Checked in and not marked safe. */
  remainingCount: number;
  /** Includes people marked safe without being checked in. */
  safeCount: number;
}

/** Compares who is checked in at `siteId` with who has been marked safe. */
export function getEvacuationHeadcount(
  workers: readonly WorkerAttendanceSummary[],
  markedSafe: readonly MarkedSafeEntry[],
  siteId: string,
): EvacuationHeadcount {
  const safeIds = new Set(markedSafe.map(entry => entry.workerId));
  const onSite = workers
    .filter(
      worker =>
        worker.currentStatus === 'on_site' &&
        // The site is unknown once a check-in is trimmed from the log.
        (worker.siteId === siteId || !worker.siteId),
    )
    .map(worker => ({ worker, isSafe: safeIds.has(worker.workerId) }))
    .sort((a, b) => Number(a.isSafe) - Number(b.isSafe));

  return {
    onSite,
    remainingCount: onSite.filter(item => !item.isSafe).length,
    safeCount: safeIds.size,
  };
}
