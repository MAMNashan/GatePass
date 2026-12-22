import { Database, Q } from '@nozbe/watermelondb';
import { AuthUser, UserRole } from '../../types/auth';
import { EmployeeProfile } from '../../types/gatepass';
import { getDatabase } from '../database';
import { ProfileModel } from '../models/profile-model';
import { TABLE_NAMES } from '../schema';

export interface ProfileRecord {
  id: string;
  profileId: string;
  workerId: string;
  email: string;
  name: string;
  role: UserRole;
  jobTitle: string;
  department: string;
  siteId: string;
  active: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface UpsertProfileInput {
  profileId: string;
  workerId: string;
  email: string;
  name: string;
  role: UserRole;
  jobTitle: string;
  department: string;
  siteId: string;
  active?: boolean;
  now?: number;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function mapProfileModel(model: ProfileModel): ProfileRecord {
  return {
    id: model.id,
    profileId: model.profileId,
    workerId: model.workerId,
    email: model.email,
    name: model.name,
    role: model.role,
    jobTitle: model.jobTitle,
    department: model.department,
    siteId: model.siteId,
    active: model.active,
    createdAt: model.createdAt,
    updatedAt: model.updatedAt,
  };
}

export function toAuthUser(profile: ProfileRecord): AuthUser {
  return {
    id: profile.profileId,
    email: profile.email,
    name: profile.name,
    role: profile.role,
  };
}

export function toEmployeeProfile(profile: ProfileRecord): EmployeeProfile {
  return {
    workerId: profile.workerId,
    name: profile.name,
    department: profile.department,
    siteId: profile.siteId,
    role: profile.jobTitle,
    active: profile.active,
  };
}

export class ProfileRepository {
  private readonly getDb: () => Database;

  constructor(database?: Database) {
    this.getDb = database ? () => database : getDatabase;
  }

  private get collection() {
    return this.getDb().get<ProfileModel>(TABLE_NAMES.profiles);
  }

  async listAll(): Promise<ProfileRecord[]> {
    const models = await this.collection
      .query(Q.sortBy('worker_id', Q.asc))
      .fetch();
    return models.map(mapProfileModel);
  }

  async listByRole(role: UserRole): Promise<ProfileRecord[]> {
    const models = await this.collection
      .query(Q.where('role', role), Q.sortBy('worker_id', Q.asc))
      .fetch();
    return models.map(mapProfileModel);
  }

  async listBySite(siteId: string): Promise<ProfileRecord[]> {
    const models = await this.collection
      .query(Q.where('site_id', siteId), Q.sortBy('worker_id', Q.asc))
      .fetch();
    return models.map(mapProfileModel);
  }

  async findByEmail(email: string): Promise<ProfileRecord | null> {
    const normalized = normalizeEmail(email);
    if (!normalized) {
      return null;
    }
    const models = await this.collection
      .query(Q.where('email', normalized))
      .fetch();
    const first = models[0];
    return first ? mapProfileModel(first) : null;
  }

  async findByWorkerId(workerId: string): Promise<ProfileRecord | null> {
    const normalized = workerId.trim();
    if (!normalized) {
      return null;
    }
    const models = await this.collection
      .query(Q.where('worker_id', normalized))
      .fetch();
    const first = models[0];
    return first ? mapProfileModel(first) : null;
  }

  async findByProfileId(profileId: string): Promise<ProfileRecord | null> {
    const normalized = profileId.trim();
    if (!normalized) {
      return null;
    }
    const models = await this.collection
      .query(Q.where('profile_id', normalized))
      .fetch();
    const first = models[0];
    return first ? mapProfileModel(first) : null;
  }

  async upsertProfile(input: UpsertProfileInput): Promise<ProfileRecord> {
    const db = this.getDb();
    const normalizedEmail = normalizeEmail(input.email);
    const now = input.now ?? Date.now();

    return db.write(async () => {
      const existing = await this.collection
        .query(
          Q.or(
            Q.where('email', normalizedEmail),
            Q.where('worker_id', input.workerId.trim()),
          ),
        )
        .fetch();

      const current = existing[0];
      if (current) {
        await current.update(record => {
          record.profileId = input.profileId;
          record.workerId = input.workerId.trim();
          record.email = normalizedEmail;
          record.name = input.name.trim();
          record.role = input.role;
          record.jobTitle = input.jobTitle.trim();
          record.department = input.department.trim();
          record.siteId = input.siteId.trim();
          record.active = input.active ?? true;
          record.updatedAt = now;
        });
        return mapProfileModel(current);
      }

      const created = await this.collection.create(record => {
        record.profileId = input.profileId;
        record.workerId = input.workerId.trim();
        record.email = normalizedEmail;
        record.name = input.name.trim();
        record.role = input.role;
        record.jobTitle = input.jobTitle.trim();
        record.department = input.department.trim();
        record.siteId = input.siteId.trim();
        record.active = input.active ?? true;
        record.createdAt = now;
        record.updatedAt = now;
      });
      return mapProfileModel(created);
    });
  }

  async seedMissingProfiles(inputs: readonly UpsertProfileInput[]): Promise<{
    inserted: number;
    existing: number;
    profiles: ProfileRecord[];
  }> {
    const db = this.getDb();
    return db.write(async () => {
      const currentModels = await this.collection.query().fetch();
      const existingEmails = new Set(currentModels.map(m => m.email));
      const existingWorkerIds = new Set(currentModels.map(m => m.workerId));

      const toInsert = inputs.filter(item => {
        const email = normalizeEmail(item.email);
        const workerId = item.workerId.trim();
        return !existingEmails.has(email) && !existingWorkerIds.has(workerId);
      });

      if (toInsert.length > 0) {
        const now = Date.now();
        const prepared = toInsert.map(item =>
          this.collection.prepareCreate(record => {
            record.profileId = item.profileId;
            record.workerId = item.workerId.trim();
            record.email = normalizeEmail(item.email);
            record.name = item.name.trim();
            record.role = item.role;
            record.jobTitle = item.jobTitle.trim();
            record.department = item.department.trim();
            record.siteId = item.siteId.trim();
            record.active = item.active ?? true;
            record.createdAt = item.now ?? now;
            record.updatedAt = item.now ?? now;
          }),
        );
        await db.batch(...prepared);
      }

      const allModels = await this.collection
        .query(Q.sortBy('worker_id', Q.asc))
        .fetch();

      return {
        inserted: toInsert.length,
        existing: currentModels.length,
        profiles: allModels.map(mapProfileModel),
      };
    });
  }
}

export const profileRepository = new ProfileRepository();
