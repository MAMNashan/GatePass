import { Database, Q } from '@nozbe/watermelondb';
import { AuthTokens, UserRole } from '../../types/auth';
import { getDatabase } from '../database';
import {
  AuthenticationModel,
  AuthRecordStatus,
} from '../models/authentication-model';
import { TABLE_NAMES } from '../schema';

export interface AuthenticationRecord {
  id: string;
  profileId: string;
  email: string;
  role: UserRole;
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  otpRequestId: string | null;
  status: AuthRecordStatus;
  authenticatedAt: number;
  updatedAt: number;
}

export interface CreateAuthSessionInput {
  profileId: string;
  email: string;
  role: UserRole;
  tokens: AuthTokens;
  otpRequestId?: string | null;
  now?: number;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function mapAuthenticationModel(
  model: AuthenticationModel,
): AuthenticationRecord {
  return {
    id: model.id,
    profileId: model.profileId,
    email: model.email,
    role: model.role,
    accessToken: model.accessToken,
    refreshToken: model.refreshToken,
    tokenType: model.tokenType,
    expiresIn: model.expiresIn,
    otpRequestId: model.otpRequestId,
    status: model.status,
    authenticatedAt: model.authenticatedAt,
    updatedAt: model.updatedAt,
  };
}

export class AuthenticationRepository {
  private readonly getDb: () => Database;

  constructor(database?: Database) {
    this.getDb = database ? () => database : getDatabase;
  }

  private get collection() {
    return this.getDb().get<AuthenticationModel>(TABLE_NAMES.authentications);
  }

  async createSession(
    input: CreateAuthSessionInput,
  ): Promise<AuthenticationRecord> {
    const db = this.getDb();
    const email = normalizeEmail(input.email);
    const now = input.now ?? Date.now();

    return db.write(async () => {
      const activeSessions = await this.collection
        .query(Q.where('email', email), Q.where('status', 'active'))
        .fetch();

      const revocations = activeSessions.map(session =>
        session.prepareUpdate(record => {
          record.status = 'revoked';
          record.updatedAt = now;
        }),
      );

      const created = this.collection.prepareCreate(record => {
        record.profileId = input.profileId;
        record.email = email;
        record.role = input.role;
        record.accessToken = input.tokens.accessToken;
        record.refreshToken = input.tokens.refreshToken;
        record.tokenType = input.tokens.tokenType;
        record.expiresIn = input.tokens.expiresIn;
        record.otpRequestId = input.otpRequestId ?? null;
        record.status = 'active';
        record.authenticatedAt = now;
        record.updatedAt = now;
      });

      await db.batch(...revocations, created);
      return mapAuthenticationModel(created);
    });
  }

  async findActiveByEmail(email: string): Promise<AuthenticationRecord | null> {
    const normalized = normalizeEmail(email);
    if (!normalized) {
      return null;
    }
    const models = await this.collection
      .query(
        Q.where('email', normalized),
        Q.where('status', 'active'),
        Q.sortBy('updated_at', Q.desc),
      )
      .fetch();
    const latest = models[0];
    return latest ? mapAuthenticationModel(latest) : null;
  }

  async findLatestActive(): Promise<AuthenticationRecord | null> {
    const models = await this.collection
      .query(Q.where('status', 'active'), Q.sortBy('updated_at', Q.desc))
      .fetch();
    const latest = models[0];
    return latest ? mapAuthenticationModel(latest) : null;
  }

  async findByRefreshToken(
    refreshToken: string,
  ): Promise<AuthenticationRecord | null> {
    const trimmed = refreshToken.trim();
    if (!trimmed) {
      return null;
    }
    const models = await this.collection
      .query(Q.where('refresh_token', trimmed))
      .fetch();
    const match = models[0];
    return match ? mapAuthenticationModel(match) : null;
  }

  async rotateTokens(
    refreshToken: string,
    nextTokens: AuthTokens,
    now: number = Date.now(),
  ): Promise<AuthenticationRecord | null> {
    const db = this.getDb();
    const trimmed = refreshToken.trim();
    if (!trimmed) {
      return null;
    }

    return db.write(async () => {
      const models = await this.collection
        .query(Q.where('refresh_token', trimmed))
        .fetch();
      const target = models[0];
      if (!target) {
        return null;
      }

      await target.update(record => {
        record.accessToken = nextTokens.accessToken;
        record.refreshToken = nextTokens.refreshToken;
        record.tokenType = nextTokens.tokenType;
        record.expiresIn = nextTokens.expiresIn;
        record.status = 'active';
        record.updatedAt = now;
      });
      return mapAuthenticationModel(target);
    });
  }

  async revokeByEmail(
    email: string,
    now: number = Date.now(),
  ): Promise<number> {
    const db = this.getDb();
    const normalized = normalizeEmail(email);
    if (!normalized) {
      return 0;
    }

    return db.write(async () => {
      const activeSessions = await this.collection
        .query(Q.where('email', normalized), Q.where('status', 'active'))
        .fetch();
      if (activeSessions.length === 0) {
        return 0;
      }
      const updates = activeSessions.map(session =>
        session.prepareUpdate(record => {
          record.status = 'revoked';
          record.updatedAt = now;
        }),
      );
      await db.batch(...updates);
      return activeSessions.length;
    });
  }

  async listByEmail(email: string): Promise<AuthenticationRecord[]> {
    const normalized = normalizeEmail(email);
    if (!normalized) {
      return [];
    }
    const models = await this.collection
      .query(Q.where('email', normalized), Q.sortBy('authenticated_at', Q.desc))
      .fetch();
    return models.map(mapAuthenticationModel);
  }
}

export const authenticationRepository = new AuthenticationRepository();
