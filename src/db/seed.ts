import { Database } from '@nozbe/watermelondb';
import { APP_CONFIG } from '../constants/config';
import { ActivityLogEntry } from '../types/gatepass';
import { getDatabase } from './database';
import { CheckInOutHistoryRepository } from './repositories/check-in-out-history-repository';
import {
  ProfileRecord,
  ProfileRepository,
  UpsertProfileInput,
} from './repositories/profile-repository';

export const SEED_PROFILES: readonly UpsertProfileInput[] = [
  // Managers (2)
  {
    profileId: 'user-site-manager',
    workerId: 'M001',
    email: 'site.manager@example.com',
    name: 'Nadia Fernando',
    role: 'manager',
    jobTitle: 'Site Operations Manager',
    department: 'Site Management',
    siteId: APP_CONFIG.CURRENT_SITE_ID,
    active: true,
  },
  {
    profileId: 'user-safety-manager',
    workerId: 'M002',
    email: 'safety.manager@example.com',
    name: 'Rohan Peris',
    role: 'manager',
    jobTitle: 'Safety & Emergency Manager',
    department: 'Health & Safety',
    siteId: APP_CONFIG.CURRENT_SITE_ID,
    active: true,
  },
  // Workers (8)
  {
    profileId: 'user-alex',
    workerId: 'W001',
    email: 'alex@example.com',
    name: 'Alex Perera',
    role: 'worker',
    jobTitle: 'Field Engineer',
    department: 'Site Operations',
    siteId: APP_CONFIG.CURRENT_SITE_ID,
    active: true,
  },
  {
    profileId: 'user-maya-silva',
    workerId: 'W002',
    email: 'maya.silva@example.com',
    name: 'Maya Silva',
    role: 'worker',
    jobTitle: 'Safety Officer',
    department: 'Electrical Safety',
    siteId: APP_CONFIG.CURRENT_SITE_ID,
    active: true,
  },
  {
    profileId: 'user-liam-fernando',
    workerId: 'W003',
    email: 'liam.fernando@example.com',
    name: 'Liam Fernando',
    role: 'worker',
    jobTitle: 'Site Coordinator',
    department: 'Logistics',
    siteId: 'SITE-2',
    active: true,
  },
  {
    profileId: 'user-priya-nair',
    workerId: 'W004',
    email: 'priya.nair@example.com',
    name: 'Priya Nair',
    role: 'worker',
    jobTitle: 'Structural Technician',
    department: 'Civil Works',
    siteId: APP_CONFIG.CURRENT_SITE_ID,
    active: true,
  },
  {
    profileId: 'user-daniel-chen',
    workerId: 'W005',
    email: 'daniel.chen@example.com',
    name: 'Daniel Chen',
    role: 'worker',
    jobTitle: 'Crane Operator',
    department: 'Heavy Equipment',
    siteId: APP_CONFIG.CURRENT_SITE_ID,
    active: true,
  },
  {
    profileId: 'user-sara-jayasinghe',
    workerId: 'W006',
    email: 'sara.jayasinghe@example.com',
    name: 'Sara Jayasinghe',
    role: 'worker',
    jobTitle: 'Quality Inspector',
    department: 'Site Operations',
    siteId: APP_CONFIG.CURRENT_SITE_ID,
    active: true,
  },
  {
    profileId: 'user-omar-hassan',
    workerId: 'W007',
    email: 'omar.hassan@example.com',
    name: 'Omar Hassan',
    role: 'worker',
    jobTitle: 'Lead Electrician',
    department: 'Electrical Safety',
    siteId: APP_CONFIG.CURRENT_SITE_ID,
    active: true,
  },
  {
    profileId: 'user-kavindi-dias',
    workerId: 'W008',
    email: 'kavindi.dias@example.com',
    name: 'Kavindi Dias',
    role: 'worker',
    jobTitle: 'Equipment Technician',
    department: 'Mechanical',
    siteId: APP_CONFIG.CURRENT_SITE_ID,
    active: true,
  },
];

export interface SeedResult {
  inserted: number;
  existing: number;
  total: number;
}

const seedPromises = new WeakMap<Database, Promise<SeedResult>>();
const profileCacheByWorkerId = new Map<string, ProfileRecord>();
const profileCacheByEmail = new Map<string, ProfileRecord>();

function cacheProfiles(profiles: readonly ProfileRecord[]): void {
  for (const profile of profiles) {
    profileCacheByWorkerId.set(profile.workerId, profile);
    profileCacheByEmail.set(profile.email.toLowerCase(), profile);
  }
}

export function cacheProfileRecord(profile: ProfileRecord): void {
  profileCacheByWorkerId.set(profile.workerId, profile);
  profileCacheByEmail.set(profile.email.toLowerCase(), profile);
}

/**
 * Synchronous profile lookup backed by the seeded DB cache (used by synchronous
 * store reducers while the full database persists asynchronously).
 */
export function findCachedProfileByWorkerId(
  workerId: string,
): ProfileRecord | null {
  const normalized = workerId.trim();
  const cached = profileCacheByWorkerId.get(normalized);
  if (cached) {
    return cached;
  }
  const seed = SEED_PROFILES.find(item => item.workerId === normalized);
  if (!seed) {
    return null;
  }
  return {
    id: seed.profileId,
    profileId: seed.profileId,
    workerId: seed.workerId,
    email: seed.email,
    name: seed.name,
    role: seed.role,
    jobTitle: seed.jobTitle,
    department: seed.department,
    siteId: seed.siteId,
    active: seed.active ?? true,
    createdAt: 0,
    updatedAt: 0,
  };
}

export function findCachedProfileByEmail(email: string): ProfileRecord | null {
  const normalized = email.trim().toLowerCase();
  const cached = profileCacheByEmail.get(normalized);
  if (cached) {
    return cached;
  }
  const seed = SEED_PROFILES.find(
    item => item.email.toLowerCase() === normalized,
  );
  if (!seed) {
    return null;
  }
  return {
    id: seed.profileId,
    profileId: seed.profileId,
    workerId: seed.workerId,
    email: seed.email,
    name: seed.name,
    role: seed.role,
    jobTitle: seed.jobTitle,
    department: seed.department,
    siteId: seed.siteId,
    active: seed.active ?? true,
    createdAt: 0,
    updatedAt: 0,
  };
}

export function clearProfileCacheForTests(): void {
  profileCacheByWorkerId.clear();
  profileCacheByEmail.clear();
}

export const SEED_HISTORY_DAYS_BACK = [1, 2] as const;

function buildLocalDayTimestamp(
  referenceTime: number,
  daysAgo: number,
  hour: number,
  minute: number,
): number {
  const date = new Date(referenceTime);
  date.setDate(date.getDate() - daysAgo);
  date.setHours(hour, minute, 0, 0);
  return date.getTime();
}

/**
 * Builds realistic previous-day check-in and check-out pairs for every seeded
 * worker so fresh installs display realistic attendance history immediately.
 * Each previous day ends with CHECK_OUT so workers start today ready to scan in.
 */
export function buildSeedCheckInOutHistory(
  referenceTime: number = Date.now(),
): ActivityLogEntry[] {
  const workers = SEED_PROFILES.filter(profile => profile.role === 'worker');
  const entries: ActivityLogEntry[] = [];

  for (const daysAgo of SEED_HISTORY_DAYS_BACK) {
    workers.forEach((worker, index) => {
      const checkInMinute = 5 + ((index * 5 + daysAgo * 3) % 40);
      const checkOutMinute = 10 + ((index * 6 + daysAgo * 4) % 45);
      const checkInAt = buildLocalDayTimestamp(
        referenceTime,
        daysAgo,
        8,
        checkInMinute,
      );
      const checkOutAt = buildLocalDayTimestamp(
        referenceTime,
        daysAgo,
        17,
        checkOutMinute,
      );

      entries.push(
        {
          id: `seed-${worker.workerId}-d${daysAgo}-out`,
          workerId: worker.workerId,
          workerName: worker.name,
          siteId: worker.siteId,
          action: 'CHECK_OUT',
          timestamp: checkOutAt,
          result: 'ALLOWED',
        },
        {
          id: `seed-${worker.workerId}-d${daysAgo}-in`,
          workerId: worker.workerId,
          workerName: worker.name,
          siteId: worker.siteId,
          action: 'CHECK_IN',
          timestamp: checkInAt,
          result: 'ALLOWED',
        },
      );
    });
  }

  return entries.sort((a, b) => b.timestamp - a.timestamp);
}

/**
 * Seeds previous-day worker check-in/out history ONLY when `check_in_out_history`
 * is completely empty so existing attendance records are never overwritten.
 */
export async function seedCheckInOutHistoryIfEmpty(
  database?: Database,
  referenceTime: number = Date.now(),
): Promise<number> {
  const db = database ?? getDatabase();
  const historyRepo = new CheckInOutHistoryRepository(db);
  const existingCount = await historyRepo.count();
  if (existingCount > 0) {
    return 0;
  }

  const seedEntries = buildSeedCheckInOutHistory(referenceTime);
  await historyRepo.recordEntries(seedEntries);
  return seedEntries.length;
}

/**
 * Idempotently seeds manager and worker profiles and initial previous-day
 * check-in/out history (only when empty) into the given WatermelonDB database.
 * Safe to call repeatedly across restarts or concurrent callers.
 */
export async function seedDatabase(database?: Database): Promise<SeedResult> {
  const db = database ?? getDatabase();
  const repo = new ProfileRepository(db);
  const result = await repo.seedMissingProfiles(SEED_PROFILES);
  cacheProfiles(result.profiles);
  await seedCheckInOutHistoryIfEmpty(db);
  return {
    inserted: result.inserted,
    existing: result.existing,
    total: result.profiles.length,
  };
}

/**
 * Ensures the active singleton database has been seeded once per DB instance.
 */
export function ensureDatabaseSeeded(database?: Database): Promise<SeedResult> {
  const db = database ?? getDatabase();
  const existing = seedPromises.get(db);
  if (existing) {
    return existing;
  }

  const promise = seedDatabase(db).catch(error => {
    seedPromises.delete(db);
    throw error;
  });
  seedPromises.set(db, promise);
  return promise;
}
