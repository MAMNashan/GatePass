import { useMemo } from 'react';
import { useGateStore } from '../store/use-gate-store';
import {
  summarizeAttendance,
  WorkerAttendanceSummary,
} from '../utils/attendance-summary';
import { useWorkerRoster } from './use-worker-roster';

const NO_WORKERS: WorkerAttendanceSummary[] = [];

/**
 * Everyone's attendance for the day of `now`. Manager screens only: stays
 * empty, and never loads the roster, unless `enabled`.
 */
export function useSiteAttendance(enabled: boolean, now: number) {
  const activityLog = useGateStore(state => state.activityLog);
  const attendanceByWorker = useGateStore(state => state.attendanceByWorker);
  const { roster, reloadRoster } = useWorkerRoster(enabled);

  /** Rostered workers plus anyone else in the log, such as past visitors. */
  const knownWorkers = useMemo(
    () =>
      enabled
        ? summarizeAttendance({
            entries: activityLog,
            roster,
            attendanceByWorker,
            now,
          })
        : NO_WORKERS,
    [activityLog, attendanceByWorker, enabled, now, roster],
  );

  /** Leaves out past visitors: only rostered workers can be "not arrived". */
  const listedWorkers = useMemo(() => {
    const rosterIds = new Set(roster.map(worker => worker.workerId));
    return knownWorkers.filter(
      summary =>
        summary.currentStatus !== 'not_arrived' ||
        rosterIds.has(summary.workerId),
    );
  }, [knownWorkers, roster]);

  return { knownWorkers, listedWorkers, reloadRoster };
}
