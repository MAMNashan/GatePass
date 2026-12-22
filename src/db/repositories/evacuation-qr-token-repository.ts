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
  alarmId: string;
  workerId: string;
  name: string;
  email: string;
  siteId: string;
  issuedAt: number;
}

export interface QrTokenRecord {
  id: string;
  tokenId: string;
  tokenKind: QrTokenKind;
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
}

export function buildAccessTokenId(workerId: string, issuedAt: number): string {
  return `access:${workerId.trim()}:${issuedAt}`;
}

export function buildEvacuationTokenId(
  alarmId: string,
  workerId: string,
): string {
  return `evac:${alarmId.trim()}:${workerId.trim()}`;
}

export function createEvacuationQrPayload(
  input: IssueEvacuationQrTokenInput & { issuedAt: number },
): EvacuationQrPayload {
  return {
    type: 'EVACUATION_QR',
    alarmId: input.alarmId.trim(),
    workerId: input.workerId.trim(),
    name: input.name.trim(),
    email: input.email.trim().toLowerCase(),
    siteId: input.siteId.trim(),
    issuedAt: input.issuedAt,
  };
}

function mapTokenModel(model: EvacuationQrTokenModel): QrTokenRecord {
  return {
    id: model.id,
    tokenId: model.tokenId,
    tokenKind: model.tokenKind,
    alarmId: model.alarmId,
    workerId: model.workerId,
    name: model.name,
    email: model.email,
    siteId: model.siteId,
    payloadJson: model.payloadJson,
    issuedAt: model.issuedAt,
    expiresAt: model.expiresAt,
    consumedAt: model.consumedAt,
    status: model.status,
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
    const tokenId = buildEvacuationTokenId(input.alarmId, input.workerId);

    return db.write(async () => {
      const existing = await this.collection
        .query(Q.where('token_id', tokenId))
        .fetch();
      if (existing[0]) {
        return mapTokenModel(existing[0]);
      }

      const issuedAt = input.issuedAt ?? Date.now();
      const payload = createEvacuationQrPayload({
        ...input,
        issuedAt,
      });

      const created = await this.collection.create(record => {
        record.tokenId = tokenId;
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
    const tokenId = buildEvacuationTokenId(alarmId, workerId);
    return this.findByTokenId(tokenId);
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
      await db.batch(...updates);
      return activeModels.length;
    });
  }
}

export const evacuationQrTokenRepository = new EvacuationQrTokenRepository();
