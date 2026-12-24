import { Database, Q } from '@nozbe/watermelondb';
import { ActivityLogEntry, AttendanceStatus } from '../../types/gatepass';
import { getDatabase } from '../database';
import { CheckInOutHistoryModel } from '../models/check-in-out-history-model';
import { TABLE_NAMES } from '../schema';

function mapHistoryModel(model: CheckInOutHistoryModel): ActivityLogEntry {
  return {
    id: model.entryId,
    workerId: model.workerId,
    ...(model.workerName !== null ? { workerName: model.workerName } : {}),
    siteId: model.siteId,
    action: model.action,
    timestamp: model.scannedAt,
    result: model.result,
  };
}

export class CheckInOutHistoryRepository {
  private readonly getDb: () => Database;

  constructor(database?: Database) {
    this.getDb = database ? () => database : getDatabase;
  }

  private get collection() {
    return this.getDb().get<CheckInOutHistoryModel>(
      TABLE_NAMES.checkInOutHistory,
    );
  }

  async recordEntry(entry: ActivityLogEntry): Promise<ActivityLogEntry> {
    const db = this.getDb();

    return db.write(async () => {
      const existing = await this.collection
        .query(Q.where('entry_id', entry.id))
        .fetch();
      if (existing[0]) {
        return mapHistoryModel(existing[0]);
      }

      const created = await this.collection.create(record => {
        record.entryId = entry.id;
        record.workerId = entry.workerId;
        record.workerName = entry.workerName ?? null;
        record.siteId = entry.siteId;
        record.action = entry.action;
        record.result = entry.result;
        record.scannedAt = entry.timestamp;
      });
      return mapHistoryModel(created);
    });
  }

  async recordEntries(entries: readonly ActivityLogEntry[]): Promise<void> {
    if (entries.length === 0) {
      return;
    }
    const db = this.getDb();

    await db.write(async () => {
      const existingModels = await this.collection.query().fetch();
      const existingIds = new Set(existingModels.map(model => model.entryId));
      const uniqueNewEntries: ActivityLogEntry[] = [];

      for (const entry of entries) {
        if (!existingIds.has(entry.id)) {
          existingIds.add(entry.id);
          uniqueNewEntries.push(entry);
        }
      }

      if (uniqueNewEntries.length === 0) {
        return;
      }

      const prepared = uniqueNewEntries.map(entry =>
        this.collection.prepareCreate(record => {
          record.entryId = entry.id;
          record.workerId = entry.workerId;
          record.workerName = entry.workerName ?? null;
          record.siteId = entry.siteId;
          record.action = entry.action;
          record.result = entry.result;
          record.scannedAt = entry.timestamp;
        }),
      );
      await db.batch(prepared);
    });
  }

  async count(): Promise<number> {
    return this.collection.query().fetchCount();
  }

  async listRecent(limit: number = 500): Promise<ActivityLogEntry[]> {
    const models = await this.collection
      .query(Q.sortBy('scanned_at', Q.desc), Q.take(limit))
      .fetch();
    return models.map(mapHistoryModel);
  }

  async listByWorker(workerId: string): Promise<ActivityLogEntry[]> {
    const trimmed = workerId.trim();
    if (!trimmed) {
      return [];
    }
    const models = await this.collection
      .query(Q.where('worker_id', trimmed), Q.sortBy('scanned_at', Q.desc))
      .fetch();
    return models.map(mapHistoryModel);
  }

  async getAttendanceMap(): Promise<Record<string, AttendanceStatus>> {
    const entries = await this.listRecent(1_000);
    const attendance: Record<string, AttendanceStatus> = {};
    // Entries are sorted newest first, so the first occurrence per worker wins.
    for (const entry of entries) {
      if (!(entry.workerId in attendance)) {
        attendance[entry.workerId] =
          entry.action === 'CHECK_IN' ? 'CHECKED_IN' : 'CHECKED_OUT';
      }
    }
    return attendance;
  }

  async clearAll(): Promise<void> {
    const db = this.getDb();
    await db.write(async () => {
      const models = await this.collection.query().fetch();
      if (models.length === 0) {
        return;
      }
      const deletions = models.map(model => model.prepareDestroyPermanently());
      await db.batch(deletions);
    });
  }
}

export const checkInOutHistoryRepository = new CheckInOutHistoryRepository();
