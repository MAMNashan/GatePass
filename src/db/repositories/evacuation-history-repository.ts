import { Database, Q } from '@nozbe/watermelondb';
import { APP_CONFIG } from '../../constants/config';
import { EvacuationEventStatus, MarkedSafeEntry } from '../../types/gatepass';
import { parseMarkSafeMethod } from '../../utils/mark-safe-method';
import { getDatabase } from '../database';
import { EvacuationHistoryModel } from '../models/evacuation-history-model';
import { TABLE_NAMES } from '../schema';

export interface EvacuationHistoryRecord {
  id: string;
  alarmId: string;
  siteId: string;
  message: string;
  status: EvacuationEventStatus;
  sequence: number | null;
  triggeredBy: string | null;
  issuedAt: number | null;
  receivedAt: number;
  clearedAt: number | null;
  safeWorkers: MarkedSafeEntry[];
}

export interface RecordEvacuationInput {
  alarmId: string;
  siteId?: string;
  message: string;
  status?: EvacuationEventStatus;
  sequence?: number;
  triggeredBy?: string;
  issuedAt?: number;
  receivedAt?: number;
  clearedAt?: number;
}

function parseSafeWorkers(rawJson: string | null): MarkedSafeEntry[] {
  if (!rawJson) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(rawJson);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const result: MarkedSafeEntry[] = [];
    for (const item of parsed) {
      if (
        typeof item === 'object' &&
        item !== null &&
        typeof (item as Record<string, unknown>).workerId === 'string' &&
        typeof (item as Record<string, unknown>).time === 'number'
      ) {
        const record = item as Record<string, unknown>;
        const workerName =
          typeof record.workerName === 'string' ? record.workerName : undefined;
        const alarmId =
          typeof record.alarmId === 'string' ? record.alarmId : undefined;
        const method = parseMarkSafeMethod(record.method);
        result.push({
          ...(alarmId !== undefined ? { alarmId } : {}),
          workerId: record.workerId as string,
          ...(workerName !== undefined ? { workerName } : {}),
          time: record.time as number,
          ...(method !== undefined ? { method } : {}),
        });
      }
    }
    return result;
  } catch {
    return [];
  }
}

function mapEvacuationModel(
  model: EvacuationHistoryModel,
): EvacuationHistoryRecord {
  return {
    id: model.id,
    alarmId: model.alarmId,
    siteId: model.siteId,
    message: model.message,
    status: model.status,
    sequence: model.sequence,
    triggeredBy: model.triggeredBy,
    issuedAt: model.issuedAt,
    receivedAt: model.receivedAt,
    clearedAt: model.clearedAt,
    safeWorkers: parseSafeWorkers(model.safeWorkersJson),
  };
}

export class EvacuationHistoryRepository {
  private readonly getDb: () => Database;

  constructor(database?: Database) {
    this.getDb = database ? () => database : getDatabase;
  }

  private get collection() {
    return this.getDb().get<EvacuationHistoryModel>(
      TABLE_NAMES.evacuationHistory,
    );
  }

  async recordEvacuation(
    input: RecordEvacuationInput,
  ): Promise<EvacuationHistoryRecord> {
    const db = this.getDb();
    const alarmId = input.alarmId.trim();
    const receivedAt = input.receivedAt ?? Date.now();

    return db.write(async () => {
      const existing = await this.collection
        .query(Q.where('alarm_id', alarmId))
        .fetch();

      const current = existing[0];
      if (current) {
        await current.update(record => {
          record.message = input.message;
          record.status = input.status ?? current.status;
          if (input.sequence !== undefined) {
            record.sequence = input.sequence;
          }
          if (input.triggeredBy !== undefined) {
            record.triggeredBy = input.triggeredBy;
          }
          if (input.issuedAt !== undefined) {
            record.issuedAt = input.issuedAt;
          }
          if (input.clearedAt !== undefined) {
            record.clearedAt = input.clearedAt;
          }
        });
        return mapEvacuationModel(current);
      }

      const created = await this.collection.create(record => {
        record.alarmId = alarmId;
        record.siteId = input.siteId ?? APP_CONFIG.CURRENT_SITE_ID;
        record.message = input.message;
        record.status = input.status ?? 'ACTIVE';
        record.sequence = input.sequence ?? null;
        record.triggeredBy = input.triggeredBy ?? null;
        record.issuedAt = input.issuedAt ?? null;
        record.receivedAt = receivedAt;
        record.clearedAt = input.clearedAt ?? null;
        record.safeWorkersJson = JSON.stringify([]);
      });
      return mapEvacuationModel(created);
    });
  }

  async markCleared(
    alarmId: string,
    clearedAt: number = Date.now(),
  ): Promise<EvacuationHistoryRecord | null> {
    const db = this.getDb();
    const trimmed = alarmId.trim();
    if (!trimmed) {
      return null;
    }

    return db.write(async () => {
      const existing = await this.collection
        .query(Q.where('alarm_id', trimmed))
        .fetch();
      const target = existing[0];
      if (!target) {
        return null;
      }

      await target.update(record => {
        record.status = 'CLEARED';
        record.clearedAt = clearedAt;
      });
      return mapEvacuationModel(target);
    });
  }

  async markAllActiveCleared(clearedAt: number = Date.now()): Promise<number> {
    const db = this.getDb();
    return db.write(async () => {
      const activeModels = await this.collection
        .query(Q.where('status', 'ACTIVE'))
        .fetch();
      if (activeModels.length === 0) {
        return 0;
      }
      const updates = activeModels.map(model =>
        model.prepareUpdate(record => {
          record.status = 'CLEARED';
          record.clearedAt = clearedAt;
        }),
      );
      await db.batch(...updates);
      return activeModels.length;
    });
  }

  async recordSafeWorker(
    alarmId: string,
    entry: MarkedSafeEntry,
  ): Promise<EvacuationHistoryRecord | null> {
    const db = this.getDb();
    const trimmed = alarmId.trim();
    if (!trimmed) {
      return null;
    }

    const normalizedEntry: MarkedSafeEntry = {
      alarmId: trimmed,
      workerId: entry.workerId,
      ...(entry.workerName !== undefined
        ? { workerName: entry.workerName }
        : {}),
      time: entry.time,
      ...(entry.method !== undefined ? { method: entry.method } : {}),
    };

    return db.write(async () => {
      const existing = await this.collection
        .query(Q.where('alarm_id', trimmed))
        .fetch();
      const target = existing[0];
      if (!target) {
        const created = await this.collection.create(record => {
          record.alarmId = trimmed;
          record.siteId = APP_CONFIG.CURRENT_SITE_ID;
          record.message =
            'Evacuate the site immediately and go to your assembly point.';
          record.status = 'ACTIVE';
          record.sequence = null;
          record.triggeredBy = null;
          record.issuedAt = null;
          record.receivedAt = normalizedEntry.time;
          record.clearedAt = null;
          record.safeWorkersJson = JSON.stringify([normalizedEntry]);
        });
        return mapEvacuationModel(created);
      }

      const currentSafe = parseSafeWorkers(target.safeWorkersJson);
      const nextSafe = [
        normalizedEntry,
        ...currentSafe.filter(
          item =>
            !(
              (item.alarmId ?? trimmed) === trimmed &&
              item.workerId === normalizedEntry.workerId
            ),
        ),
      ].sort((a, b) => b.time - a.time);

      await target.update(record => {
        record.safeWorkersJson = JSON.stringify(nextSafe);
      });
      return mapEvacuationModel(target);
    });
  }

  async findByAlarmId(
    alarmId: string,
  ): Promise<EvacuationHistoryRecord | null> {
    const trimmed = alarmId.trim();
    if (!trimmed) {
      return null;
    }
    const models = await this.collection
      .query(Q.where('alarm_id', trimmed))
      .fetch();
    const match = models[0];
    return match ? mapEvacuationModel(match) : null;
  }

  async findLatestActive(): Promise<EvacuationHistoryRecord | null> {
    const models = await this.collection
      .query(Q.where('status', 'ACTIVE'), Q.sortBy('received_at', Q.desc))
      .fetch();
    const latest = models[0];
    return latest ? mapEvacuationModel(latest) : null;
  }

  async listAll(limit: number = 100): Promise<EvacuationHistoryRecord[]> {
    const models = await this.collection
      .query(Q.sortBy('received_at', Q.desc), Q.take(limit))
      .fetch();
    return models.map(mapEvacuationModel);
  }
}

export const evacuationHistoryRepository = new EvacuationHistoryRepository();
