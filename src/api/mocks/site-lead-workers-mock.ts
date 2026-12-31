import { APP_CONFIG } from '../../constants/config';
import { SiteLeadWorkerCandidate } from '../../types/site-lead';

/**
 * Deterministic count of generated mock workers appended after seeded roster
 * records (`W001`..`W008`) to exercise 1,000+ list performance in W3-05.
 */
export const SITE_LEAD_GENERATED_WORKER_COUNT = 1_000;

const FIRST_NAMES: readonly string[] = [
  'Aarav',
  'Amaya',
  'Bimal',
  'Chathura',
  'Devika',
  'Eshan',
  'Farah',
  'Gayan',
  'Harini',
  'Ishan',
  'Janani',
  'Kasun',
  'Lakshmi',
  'Malith',
  'Nadeesha',
  'Oshadha',
  'Pasan',
  'Rashmi',
  'Sajith',
  'Tharushi',
];

const LAST_NAMES: readonly string[] = [
  'Abeysekera',
  'Bandara',
  'De Silva',
  'Dissanayake',
  'Ekanayake',
  'Fernando',
  'Gunasekara',
  'Herath',
  'Jayasuriya',
  'Karunaratne',
  'Liyanage',
  'Mendis',
  'Nanayakkara',
  'Perera',
  'Rajapaksa',
  'Samarasinghe',
  'Senanayake',
  'Wickramasinghe',
  'Wijesinghe',
  'Yapa',
];

const ROLES: readonly string[] = [
  'Field Engineer',
  'Safety Officer',
  'Structural Technician',
  'Crane Operator',
  'Quality Inspector',
  'Lead Electrician',
  'Equipment Technician',
  'Site Coordinator',
  'Civil Supervisor',
  'Scaffolding Lead',
];

let cachedMockWorkers: readonly SiteLeadWorkerCandidate[] | null = null;

/**
 * Generates a deterministic list of mock workers (`W1001`..`W{1000+count}`)
 * without colliding with seeded roster IDs (`W001`..`W008`).
 */
export function generateMockSiteLeadWorkers(
  count: number = SITE_LEAD_GENERATED_WORKER_COUNT,
): SiteLeadWorkerCandidate[] {
  const safeCount = Math.max(0, Math.floor(count));
  const workers: SiteLeadWorkerCandidate[] = [];

  for (let index = 0; index < safeCount; index += 1) {
    const numericId = 1_001 + index;
    const workerId = `W${numericId}`;
    const firstName = FIRST_NAMES[index % FIRST_NAMES.length];
    const lastName =
      LAST_NAMES[Math.floor(index / FIRST_NAMES.length) % LAST_NAMES.length];
    const role = ROLES[index % ROLES.length];
    // Assign 90% to primary site so Site Lead filtering exercises large on-site sets.
    const siteId = index % 10 === 9 ? 'SITE-2' : APP_CONFIG.CURRENT_SITE_ID;

    workers.push({
      workerId,
      badgeId: `BADGE-${workerId}`,
      name: `${firstName} ${lastName}`,
      role,
      siteId,
      attendanceStatus: 'UNKNOWN',
      lastEventAt: null,
    });
  }

  return workers;
}

/** Returns the memoized deterministic 1,000-worker mock directory. */
export function getMockSiteLeadWorkers(): readonly SiteLeadWorkerCandidate[] {
  if (!cachedMockWorkers) {
    cachedMockWorkers = generateMockSiteLeadWorkers(
      SITE_LEAD_GENERATED_WORKER_COUNT,
    );
  }
  return cachedMockWorkers;
}
