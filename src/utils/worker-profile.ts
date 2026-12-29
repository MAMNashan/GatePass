import { APP_CONFIG } from '../constants/config';
import { findCachedProfileByWorkerId } from '../db';
import { WorkerProfile } from '../types/evacuation';
import { cleanWorkerName } from './attendance-summary';

/** Saved profile of a worker, or what is known about a visitor without one. */
export function getWorkerProfile(
  workerId: string,
  known: { name?: string; siteId?: string } = {},
): WorkerProfile {
  const saved = findCachedProfileByWorkerId(workerId);
  return {
    workerId,
    name: cleanWorkerName(saved?.name ?? known.name ?? '') || workerId,
    siteId: known.siteId || saved?.siteId || APP_CONFIG.CURRENT_SITE_ID,
    jobTitle: saved?.jobTitle,
    department: saved?.department,
  };
}
