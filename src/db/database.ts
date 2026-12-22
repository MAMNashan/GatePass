import AsyncStorage from '@react-native-async-storage/async-storage';
import { Database, DatabaseAdapter } from '@nozbe/watermelondb';
import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';
import SQLiteAdapter from '@nozbe/watermelondb/adapters/sqlite';
import { NativeModules } from 'react-native';
import { AuthenticationModel } from './models/authentication-model';
import { CheckInOutHistoryModel } from './models/check-in-out-history-model';
import { EvacuationHistoryModel } from './models/evacuation-history-model';
import { EvacuationQrTokenModel } from './models/evacuation-qr-token-model';
import { ProfileModel } from './models/profile-model';
import { gatepassSchema } from './schema';

export const GATEPASS_DB_NAME = 'gatepass_local_db';
const LOKI_ASYNC_STORAGE_PREFIX = 'gatepass-wmdb-loki:';

export type DatabaseAdapterKind = 'sqlite' | 'lokijs';

interface LokiPersistenceAdapter {
  loadDatabase: (
    dbname: string,
    callback: (value: string | null) => void,
  ) => void;
  saveDatabase: (
    dbname: string,
    dbstring: string,
    callback: (err?: Error | null) => void,
  ) => void;
  deleteDatabase: (
    dbname: string,
    callback: (err?: Error | null) => void,
  ) => void;
}

class InMemoryLokiPersistenceAdapter implements LokiPersistenceAdapter {
  private readonly store = new Map<string, string>();

  loadDatabase(dbname: string, callback: (value: string | null) => void): void {
    callback(this.store.get(dbname) ?? null);
  }

  saveDatabase(
    dbname: string,
    dbstring: string,
    callback: (err?: Error | null) => void,
  ): void {
    this.store.set(dbname, dbstring);
    callback();
  }

  deleteDatabase(dbname: string, callback: (err?: Error | null) => void): void {
    this.store.delete(dbname);
    callback();
  }
}

class AsyncStorageLokiPersistenceAdapter implements LokiPersistenceAdapter {
  loadDatabase(dbname: string, callback: (value: string | null) => void): void {
    AsyncStorage.getItem(`${LOKI_ASYNC_STORAGE_PREFIX}${dbname}`)
      .then(value => callback(value))
      .catch(() => callback(null));
  }

  saveDatabase(
    dbname: string,
    dbstring: string,
    callback: (err?: Error | null) => void,
  ): void {
    AsyncStorage.setItem(`${LOKI_ASYNC_STORAGE_PREFIX}${dbname}`, dbstring)
      .then(() => callback())
      .catch(error =>
        callback(error instanceof Error ? error : new Error(String(error))),
      );
  }

  deleteDatabase(dbname: string, callback: (err?: Error | null) => void): void {
    AsyncStorage.removeItem(`${LOKI_ASYNC_STORAGE_PREFIX}${dbname}`)
      .then(() => callback())
      .catch(error =>
        callback(error instanceof Error ? error : new Error(String(error))),
      );
  }
}

export const MODEL_CLASSES = [
  ProfileModel,
  AuthenticationModel,
  CheckInOutHistoryModel,
  EvacuationHistoryModel,
  EvacuationQrTokenModel,
];

function isJestEnvironment(): boolean {
  return process.env.JEST_WORKER_ID !== undefined;
}

function hasNativeSqliteBridge(): boolean {
  const modules = NativeModules as Record<string, unknown> | undefined;
  return Boolean(modules?.WMDatabaseBridge);
}

export function createGatepassAdapter(options?: {
  dbName?: string;
  forceInMemory?: boolean;
}): { adapter: DatabaseAdapter; kind: DatabaseAdapterKind } {
  const dbName = options?.dbName ?? GATEPASS_DB_NAME;
  const forceInMemory = options?.forceInMemory ?? false;

  if (!forceInMemory && !isJestEnvironment() && hasNativeSqliteBridge()) {
    const sqliteAdapter = new SQLiteAdapter({
      schema: gatepassSchema,
      dbName,
      jsi: false,
      onSetUpError: error => {
        if (__DEV__) {
          console.error('[DB][SQLite] Setup error:', error);
        }
      },
    });
    return { adapter: sqliteAdapter, kind: 'sqlite' };
  }

  const persistenceAdapter =
    forceInMemory || isJestEnvironment()
      ? new InMemoryLokiPersistenceAdapter()
      : new AsyncStorageLokiPersistenceAdapter();

  const lokiAdapter = new LokiJSAdapter({
    schema: gatepassSchema,
    dbName,
    useWebWorker: false,
    useIncrementalIndexedDB: true,
    extraLokiOptions: {
      autosave: !forceInMemory && !isJestEnvironment(),
      autosaveInterval: 500,
    },
    _testLokiAdapter: persistenceAdapter,
  });

  return { adapter: lokiAdapter, kind: 'lokijs' };
}

export function createGatepassDatabase(options?: {
  dbName?: string;
  forceInMemory?: boolean;
}): { database: Database; adapterKind: DatabaseAdapterKind } {
  const { adapter, kind } = createGatepassAdapter(options);
  const database = new Database({
    adapter,
    modelClasses: MODEL_CLASSES,
  });
  return { database, adapterKind: kind };
}

let singletonDatabase: Database | null = null;
let singletonAdapterKind: DatabaseAdapterKind = 'lokijs';

export function getDatabase(): Database {
  if (!singletonDatabase) {
    const created = createGatepassDatabase();
    singletonDatabase = created.database;
    singletonAdapterKind = created.adapterKind;
  }
  return singletonDatabase;
}

export function getDatabaseAdapterKind(): DatabaseAdapterKind {
  getDatabase();
  return singletonAdapterKind;
}

export async function resetDatabaseForTests(): Promise<Database> {
  const created = createGatepassDatabase({
    dbName: `${GATEPASS_DB_NAME}_test_${Date.now().toString(36)}`,
    forceInMemory: true,
  });
  singletonDatabase = created.database;
  singletonAdapterKind = created.adapterKind;
  return singletonDatabase;
}
