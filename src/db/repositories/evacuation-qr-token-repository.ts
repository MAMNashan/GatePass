import { Database, Q } from '@nozbe/watermelondb';
import { getDatabase } from '../database';
import {
  EvacuationQrTokenModel,
  QrTokenKind,
  QrTokenStatus,
} from '../models/evacuation-qr-token-model';
import { TABLE_NAMES } from '../schema';

export interface EvacuationQrPayload {
  type: 'EVACUATION_QR';
  token: string;
  evacuationId: string;
  alarmId: string;
  workerId: string;
  name: string;
  email: string;
  siteId: string;
  issuedAt: number;
}

export type EvacuationTokenStatusCode =
  | 'ACTIVE'
  | 'CONSUMED'
  | 'EXPIRED'
  | 'REVOKED';

export interface QrTokenRecord {
  id: string;
  token: string;
  tokenId: string;
  tokenKind: QrTokenKind;
  evacuationId: string | null;
  alarmId: string | null;
  workerId: string;
  name: string;
  email: string;
  siteId: string;
  payloadJson: string;
  issuedAt: number;
  expiresAt: number | null;
  consumedAt: number | null;
  status: QrTokenStatus;
  statusCode: EvacuationTokenStatusCode;
}

export interface UpsertAccessQrTokenInput {
  workerId: string;
  name: string;
  email: string;
  siteId: string;
  issuedAt: number;
  expiresAt: number;
  payloadJson: string;
  status?: QrTokenStatus;
  consumedAt?: number | null;
}

export interface IssueEvacuationQrTokenInput {
  alarmId: string;
  workerId: string;
  name: string;
  email: string;
  siteId: string;
  issuedAt?: number;
  token?: string;
}

export function buildAccessTokenId(workerId: string, issuedAt: number): string {
  return `access:${workerId.trim()}:${issuedAt}`;
}

function hashTokenSeed(input: string): string {
  // Deterministic 64-bit polynomial hash (two 32-bit lanes, no bitwise ops) so
  // identical (alarmId, workerId) pairs produce the exact same unique token
  // across Manager and Worker devices while different evacuations or workers
  // always produce distinct tokens.
  const MOD = 0x100000000;
  let h1 = 2166136261;
  let h2 = 33554467;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h1 = (h1 * 16777619 + code + i * 31) % MOD;
    h2 = (h2 * 65599 + code * (i + 7)) % MOD;
  }
  const part1 = h1.toString(16).padStart(8, '0').toUpperCase();
  const part2 = h2.toString(16).padStart(8, '0').toUpperCase();
  return `${part1}${part2}`.slice(0, 12);
}

/**
 * Generates a unique, per-evacuation, per-worker evacuation QR token string.
 * Distinct evacuations (e.g. morning vs evening) and distinct workers always
 * produce different tokens.
 */
export function buildEvacuationQrToken(
  alarmId: string,
  workerId: string,
): string {
  const cleanAlarm = alarmId.trim();
  const cleanWorker = workerId.trim().toUpperCase();
  const digest = hashTokenSeed(`gatepass-evac-qr|${cleanAlarm}|${cleanWorker}`);
  return `EVACQR-${digest}-${cleanWorker}`;
}

export function buildEvacuationTokenId(
  alarmId: string,
  workerId: string,
): string {
  return buildEvacuationQrToken(alarmId, workerId);
}

export function createEvacuationQrPayload(
  input: IssueEvacuationQrTokenInput & { issuedAt: number },
): EvacuationQrPayload {
  const alarmId = input.alarmId.trim();
  const workerId = input.workerId.trim();
  const token =
    input.token?.trim() || buildEvacuationQrToken(alarmId, workerId);
  return {
    type: 'EVACUATION_QR',
    token,
    evacuationId: alarmId,
    alarmId,
    workerId,
    name: input.name.trim(),
    email: input.email.trim().toLowerCase(),
    siteId: input.siteId.trim(),
    issuedAt: input.issuedAt,
  };
}

function toStatusCode(status: QrTokenStatus): EvacuationTokenStatusCode {
  switch (status) {
    case 'consumed':
      return 'CONSUMED';
    case 'revoked':
      return 'REVOKED';
    case 'expired':
      return 'EXPIRED';
    default:
      return 'ACTIVE';
  }
}

function mapTokenModel(model: EvacuationQrTokenModel): QrTokenRecord {
  const status = model.status;
  return {
    id: model.id,
    token: model.tokenId,
    tokenId: model.tokenId,
    tokenKind: model.tokenKind,
    evacuationId: model.alarmId,
    alarmId: model.alarmId,
    workerId: model.workerId,
    name: model.name,
    email: model.email,
    siteId: model.siteId,
    payloadJson: model.payloadJson,
    issuedAt: model.issuedAt,
    expiresAt: model.expiresAt,
    consumedAt: model.consumedAt,
    status,
    statusCode: toStatusCode(status),
  };
}

export class EvacuationQrTokenRepository {
  private readonly getDb: () => Database;

  constructor(database?: Database) {
    this.getDb = database ? () => database : getDatabase;
  }

  private get collection() {
    return this.getDb().get<EvacuationQrTokenModel>(
      TABLE_NAMES.evacuationQrTokens,
    );
  }

  async upsertAccessToken(
    input: UpsertAccessQrTokenInput,
  ): Promise<QrTokenRecord> {
    const db = this.getDb();
    const tokenId = buildAccessTokenId(input.workerId, input.issuedAt);

    return db.write(async () => {
      const existing = await this.collection
        .query(Q.where('token_id', tokenId))
        .fetch();
      const current = existing[0];
      if (current) {
        await current.update(record => {
          record.name = input.name.trim();
          record.email = input.email.trim().toLowerCase();
          record.siteId = input.siteId.trim();
          record.payloadJson = input.payloadJson;
          record.expiresAt = input.expiresAt;
          if (input.status !== undefined) {
            record.status = input.status;
          }
          if (input.consumedAt !== undefined) {
            record.consumedAt = input.consumedAt;
          }
        });
        return mapTokenModel(current);
      }

      const created = await this.collection.create(record => {
        record.tokenId = tokenId;
        record.tokenKind = 'access';
        record.alarmId = null;
        record.workerId = input.workerId.trim();
        record.name = input.name.trim();
        record.email = input.email.trim().toLowerCase();
        record.siteId = input.siteId.trim();
        record.payloadJson = input.payloadJson;
        record.issuedAt = input.issuedAt;
        record.expiresAt = input.expiresAt;
        record.consumedAt = input.consumedAt ?? null;
        record.status = input.status ?? 'active';
      });
      return mapTokenModel(created);
    });
  }

  async findAccessToken(
    workerId: string,
    issuedAt: number,
  ): Promise<QrTokenRecord | null> {
    const tokenId = buildAccessTokenId(workerId, issuedAt);
    return this.findByTokenId(tokenId);
  }

  async markAccessTokenConsumed(
    workerId: string,
    issuedAt: number,
    consumedAt: number = Date.now(),
  ): Promise<QrTokenRecord | null> {
    const tokenId = buildAccessTokenId(workerId, issuedAt);
    return this.markTokenConsumed(tokenId, consumedAt);
  }

  async getOrCreateEvacuationToken(
    input: IssueEvacuationQrTokenInput,
  ): Promise<QrTokenRecord> {
    const db = this.getDb();
    const alarmId = input.alarmId.trim();
    const workerId = input.workerId.trim();
    const token =
      input.token?.trim() || buildEvacuationQrToken(alarmId, workerId);

    return db.write(async () => {
      const existing = await this.collection
        .query(
          Q.where('token_kind', 'evacuation'),
          Q.where('alarm_id', alarmId),
          Q.where('worker_id', workerId),
        )
        .fetch();
      if (existing[0]) {
        return mapTokenModel(existing[0]);
      }

      const issuedAt = input.issuedAt ?? Date.now();
      const payload = createEvacuationQrPayload({
        ...input,
        alarmId,
        workerId,
        token,
        issuedAt,
      });

      const created = await this.collection.create(record => {
        record.tokenId = payload.token;
        record.tokenKind = 'evacuation';
        record.alarmId = payload.alarmId;
        record.workerId = payload.workerId;
        record.name = payload.name;
        record.email = payload.email;
        record.siteId = payload.siteId;
        record.payloadJson = JSON.stringify(payload);
        record.issuedAt = payload.issuedAt;
        record.expiresAt = null;
        record.consumedAt = null;
        record.status = 'active';
      });
      return mapTokenModel(created);
    });
  }

  async findEvacuationToken(
    alarmId: string,
    workerId: string,
  ): Promise<QrTokenRecord | null> {
    const cleanAlarm = alarmId.trim();
    const cleanWorker = workerId.trim();
    if (!cleanAlarm || !cleanWorker) {
      return null;
    }
    const models = await this.collection
      .query(
        Q.where('token_kind', 'evacuation'),
        Q.where('alarm_id', cleanAlarm),
        Q.where('worker_id', cleanWorker),
      )
      .fetch();
    const match = models[0];
    return match ? mapTokenModel(match) : null;
  }

  async findByToken(token: string): Promise<QrTokenRecord | null> {
    return this.findByTokenId(token);
  }

  async findByTokenId(tokenId: string): Promise<QrTokenRecord | null> {
    const trimmed = tokenId.trim();
    if (!trimmed) {
      return null;
    }
    const models = await this.collection
      .query(Q.where('token_id', trimmed))
      .fetch();
    const match = models[0];
    return match ? mapTokenModel(match) : null;
  }

  async listEvacuationTokensByAlarm(alarmId: string): Promise<QrTokenRecord[]> {
    const trimmed = alarmId.trim();
    if (!trimmed) {
      return [];
    }
    const models = await this.collection
      .query(
        Q.where('token_kind', 'evacuation'),
        Q.where('alarm_id', trimmed),
        Q.sortBy('issued_at', Q.desc),
      )
      .fetch();
    return models.map(mapTokenModel);
  }

  async listByWorker(
    workerId: string,
    tokenKind?: QrTokenKind,
  ): Promise<QrTokenRecord[]> {
    const trimmed = workerId.trim();
    if (!trimmed) {
      return [];
    }
    const conditions = [Q.where('worker_id', trimmed)];
    if (tokenKind) {
      conditions.push(Q.where('token_kind', tokenKind));
    }
    const models = await this.collection
      .query(...conditions, Q.sortBy('issued_at', Q.desc))
      .fetch();
    return models.map(mapTokenModel);
  }

  async listEvacuationTokensByWorker(
    workerId: string,
  ): Promise<QrTokenRecord[]> {
    return this.listByWorker(workerId, 'evacuation');
  }

  async listAccessTokensByWorker(workerId: string): Promise<QrTokenRecord[]> {
    return this.listByWorker(workerId, 'access');
  }

  async listAllEvacuationTokens(limit: number = 200): Promise<QrTokenRecord[]> {
    const models = await this.collection
      .query(
        Q.where('token_kind', 'evacuation'),
        Q.sortBy('issued_at', Q.desc),
        Q.take(limit),
      )
      .fetch();
    return models.map(mapTokenModel);
  }

  async markTokenExpired(tokenId: string): Promise<QrTokenRecord | null> {
    const db = this.getDb();
    const trimmed = tokenId.trim();
    if (!trimmed) {
      return null;
    }

    return db.write(async () => {
      const models = await this.collection
        .query(Q.where('token_id', trimmed))
        .fetch();
      const target = models[0];
      if (!target || target.status !== 'active') {
        return target ? mapTokenModel(target) : null;
      }

      await target.update(record => {
        record.status = 'expired';
      });
      return mapTokenModel(target);
    });
  }

  async markTokenConsumed(
    tokenId: string,
    consumedAt: number = Date.now(),
  ): Promise<QrTokenRecord | null> {
    const db = this.getDb();
    const trimmed = tokenId.trim();
    if (!trimmed) {
      return null;
    }

    return db.write(async () => {
      const models = await this.collection
        .query(Q.where('token_id', trimmed))
        .fetch();
      const target = models[0];
      if (!target) {
        return null;
      }

      await target.update(record => {
        record.status = 'consumed';
        record.consumedAt = consumedAt;
      });
      return mapTokenModel(target);
    });
  }

  async revokeEvacuationTokensForAlarm(alarmId: string): Promise<number> {
    const db = this.getDb();
    const trimmed = alarmId.trim();
    if (!trimmed) {
      return 0;
    }

    return db.write(async () => {
      const activeModels = await this.collection
        .query(
          Q.where('token_kind', 'evacuation'),
          Q.where('alarm_id', trimmed),
          Q.where('status', 'active'),
        )
        .fetch();
      if (activeModels.length === 0) {
        return 0;
      }
      const updates = activeModels.map(model =>
        model.prepareUpdate(record => {
          record.status = 'revoked';
        }),
      );
      await db.batch(updates);
      return activeModels.length;
    });
  }

  async revokeAllActiveEvacuationTokens(): Promise<number> {
    const db = this.getDb();
    return db.write(async () => {
      const activeModels = await this.collection
        .query(Q.where('token_kind', 'evacuation'), Q.where('status', 'active'))
        .fetch();
      if (activeModels.length === 0) {
        return 0;
      }
      const updates = activeModels.map(model =>
        model.prepareUpdate(record => {
          record.status = 'revoked';
        }),
      );
      await db.batch(updates);
      return activeModels.length;
    });
  }
}

export const evacuationQrTokenRepository = new EvacuationQrTokenRepository();
