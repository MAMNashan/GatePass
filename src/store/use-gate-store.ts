import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { dispatchAttendanceNotification } from '../api/services/attendance-notification-dispatch';
import { recordAccessQrTokenMetadata } from '../api/services/evacuation-qr-service';
import { SAMPLE_CURRENT_WORKER } from '../constants/config';
import {
  checkInOutHistoryRepository,
  ensureDatabaseSeeded,
  findCachedProfileByWorkerId,
  profileRepository,
  toEmployeeProfile,
} from '../db';
import {
  ActivityLogEntry,
  AttendanceAction,
  AttendanceStatus,
  EmployeeProfile,
  QrPassPayload,
} from '../types/gatepass';

/** Keep the saved log small enough for fast AsyncStorage reads. */
export const MAX_ACTIVITY_LOG_ENTRIES = 500;

interface PendingScanPersistence {
  entry: ActivityLogEntry;
  /** Null for scans received from another phone: no pass was read here. */
  payload: QrPassPayload | null;
  scannedAt: number;
}

let pendingScans: PendingScanPersistence[] = [];
let pendingClear = false;
/** Bumped on every local change so a slower database read cannot undo it. */
let gateRevision = 0;
let flushPromise: Promise<void> | null = null;

function scheduleGateDbFlush(): Promise<void> {
  if (!flushPromise) {
    flushPromise = Promise.resolve()
      .then(async () => {
        while (pendingClear || pendingScans.length > 0) {
          if (pendingClear) {
            // Scans queued before the clear are already gone; keep newer ones.
            pendingClear = false;
            await checkInOutHistoryRepository.clearAll().catch(() => undefined);
            continue;
          }

          const batch = pendingScans;
          pendingScans = [];
          await checkInOutHistoryRepository
            .recordEntries(batch.map(item => item.entry))
            .catch(() => undefined);

          // Record access QR token consumption metadata for recent scans.
          const latestTokenTargets = batch.slice(-10);
          for (const item of latestTokenTargets) {
            if (!item.payload) {
              continue;
            }
            await recordAccessQrTokenMetadata(item.payload, {
              name: item.entry.workerName,
              status: 'consumed',
              consumedAt: item.scannedAt,
            }).catch(() => undefined);
          }
        }
      })
      .finally(() => {
        flushPromise = null;
      });
  }
  return flushPromise;
}

export async function flushGateDatabaseWrites(): Promise<void> {
  if (flushPromise) {
    await flushPromise;
  }
}

/** A pass is identified by who it belongs to and when it was issued. */
export function getPassKey(payload: QrPassPayload): string {
  return `${payload.workerId}:${payload.issuedAt}`;
}

export interface GateState {
  currentWorker: EmployeeProfile;
  attendanceByWorker: Record<string, AttendanceStatus>;
  activityLog: ActivityLogEntry[];
  /**
   * Passes that were already accepted, mapped to their expiry time.
   * In memory only: every pass expires after 30 s, so there is nothing
   * worth saving across restarts.
   */
  usedPasses: Record<string, number>;
  hasHydrated: boolean;
  storageError: string | null;

  isPassAlreadyUsed: (payload: QrPassPayload) => boolean;

  setCurrentWorker: (worker: EmployeeProfile) => void;
  hydrateFromDatabase: (workerEmail?: string) => Promise<void>;
  recordAccessScan: (payload: QrPassPayload, now?: number) => ActivityLogEntry;
  /** Records an explicit CHECK_IN or CHECK_OUT (used by Site Lead mode). */
  recordExplicitAttendance: (params: {
    workerId: string;
    workerName?: string;
    siteId: string;
    action: AttendanceAction;
    now?: number;
  }) => ActivityLogEntry;
  /** Merges scans made on other phones. Repeats are ignored by entry ID. */
  receiveAttendanceEntries: (entries: readonly ActivityLogEntry[]) => void;
  getWorkerStatus: (workerId: string) => AttendanceStatus;
  clearHistory: () => void;
  setHasHydrated: (hydrated: boolean) => void;
  setStorageError: (error: string | null) => void;
}

export const useGateStore = create<GateState>()(
  persist(
    (set, get) => ({
      currentWorker: SAMPLE_CURRENT_WORKER,
      attendanceByWorker: {},
      activityLog: [],
      usedPasses: {},
      hasHydrated: false,
      storageError: null,

      isPassAlreadyUsed: (payload: QrPassPayload) => {
        return getPassKey(payload) in get().usedPasses;
      },

      getWorkerStatus: (workerId: string) => {
        return get().attendanceByWorker[workerId] ?? 'CHECKED_OUT';
      },

      setCurrentWorker: (worker: EmployeeProfile) => {
        set({ currentWorker: worker });
      },

      hydrateFromDatabase: async (workerEmail?: string) => {
        try {
          await ensureDatabaseSeeded();
          const requestedWorkerId = get().currentWorker.workerId;
          const readDatabase = async () => {
            await flushGateDatabaseWrites();
            return Promise.all([
              checkInOutHistoryRepository.listRecent(MAX_ACTIVITY_LOG_ENTRIES),
              checkInOutHistoryRepository.getAttendanceMap(),
              workerEmail
                ? profileRepository.findByEmail(workerEmail)
                : profileRepository.findByWorkerId(requestedWorkerId),
            ]);
          };

          // Read again if a scan landed meanwhile, or it would vanish.
          let revision = gateRevision;
          let snapshot = await readDatabase();
          while (revision !== gateRevision) {
            revision = gateRevision;
            snapshot = await readDatabase();
          }
          const [entries, attendanceMap, profile] = snapshot;
          // A sign-in may have changed the worker while this was reading.
          const isProfileCurrent =
            workerEmail !== undefined ||
            get().currentWorker.workerId === requestedWorkerId;

          set({
            ...(profile && isProfileCurrent
              ? { currentWorker: toEmployeeProfile(profile) }
              : {}),
            ...(entries.length > 0
              ? {
                  activityLog: entries,
                  attendanceByWorker: attendanceMap,
                }
              : {}),
            hasHydrated: true,
            storageError: null,
          });
        } catch (error) {
          set({
            hasHydrated: true,
            storageError:
              error instanceof Error
                ? error.message
                : 'Failed to load local database history.',
          });
        }
      },

      recordAccessScan: (payload: QrPassPayload, now: number = Date.now()) => {
        const previousStatus =
          get().attendanceByWorker[payload.workerId] ?? 'CHECKED_OUT';

        // Alternating rule:
        // Checked out (or first scan) -> CHECK_IN
        // Checked in -> CHECK_OUT
        const action: AttendanceAction =
          previousStatus === 'CHECKED_OUT' ? 'CHECK_IN' : 'CHECK_OUT';
        const nextStatus: AttendanceStatus =
          action === 'CHECK_IN' ? 'CHECKED_IN' : 'CHECKED_OUT';

        const knownProfile = findCachedProfileByWorkerId(payload.workerId);
        const entry: ActivityLogEntry = {
          id: `${payload.workerId}-${now}-${Math.random()
            .toString(36)
            .slice(2, 7)}`,
          workerId: payload.workerId,
          workerName: knownProfile?.name,
          siteId: payload.siteId,
          action,
          timestamp: now,
          result: 'ALLOWED',
        };

        set(state => {
          // Remember this pass so the same QR cannot be scanned twice,
          // and forget passes that have already expired.
          const usedPasses: Record<string, number> = {};
          for (const [key, expiresAt] of Object.entries(state.usedPasses)) {
            if (expiresAt >= now) {
              usedPasses[key] = expiresAt;
            }
          }
          usedPasses[getPassKey(payload)] = payload.expiresAt;

          return {
            attendanceByWorker: {
              ...state.attendanceByWorker,
              [payload.workerId]: nextStatus,
            },
            // Keep newest activity first
            activityLog: [entry, ...state.activityLog].slice(
              0,
              MAX_ACTIVITY_LOG_ENTRIES,
            ),
            usedPasses,
            storageError: null,
          };
        });

        gateRevision += 1;
        pendingScans.push({ entry, payload, scannedAt: now });
        scheduleGateDbFlush().catch(() => undefined);

        return entry;
      },

      recordExplicitAttendance: ({
        workerId,
        workerName,
        siteId,
        action,
        now = Date.now(),
      }) => {
        const nextStatus: AttendanceStatus =
          action === 'CHECK_IN' ? 'CHECKED_IN' : 'CHECKED_OUT';
        const knownProfile = findCachedProfileByWorkerId(workerId);
        const entry: ActivityLogEntry = {
          id: `${workerId}-${now}-${Math.random().toString(36).slice(2, 7)}`,
          workerId,
          workerName: workerName ?? knownProfile?.name,
          siteId,
          action,
          timestamp: now,
          result: 'ALLOWED',
        };

        set(state => ({
          attendanceByWorker: {
            ...state.attendanceByWorker,
            [workerId]: nextStatus,
          },
          activityLog: [entry, ...state.activityLog].slice(
            0,
            MAX_ACTIVITY_LOG_ENTRIES,
          ),
          storageError: null,
        }));

        gateRevision += 1;
        pendingScans.push({ entry, payload: null, scannedAt: now });
        scheduleGateDbFlush().catch(() => undefined);

        dispatchAttendanceNotification({
          entryId: entry.id,
          workerId: entry.workerId,
          workerName: entry.workerName,
          action: entry.action,
          siteId: entry.siteId,
          timestamp: entry.timestamp,
        });

        return entry;
      },

      receiveAttendanceEntries: (entries: readonly ActivityLogEntry[]) => {
        const { activityLog, attendanceByWorker } = get();
        const knownIds = new Set(activityLog.map(entry => entry.id));
        const unseen = new Map(
          entries
            .filter(entry => !knownIds.has(entry.id))
            .map(entry => [entry.id, entry]),
        );

        // Messages can arrive late, so place entries by scan time. The ID
        // settles ties, so every phone keeps the same entries at the cap.
        const nextLog = [...unseen.values(), ...activityLog]
          .sort((a, b) => b.timestamp - a.timestamp || (a.id < b.id ? 1 : -1))
          .slice(0, MAX_ACTIVITY_LOG_ENTRIES);
        const added = nextLog.filter(entry => unseen.has(entry.id));
        if (added.length === 0) {
          return;
        }

        const nextAttendance = { ...attendanceByWorker };
        for (const { workerId } of added) {
          const latest = nextLog.find(item => item.workerId === workerId);
          nextAttendance[workerId] =
            latest?.action === 'CHECK_IN' ? 'CHECKED_IN' : 'CHECKED_OUT';
        }
        set({ activityLog: nextLog, attendanceByWorker: nextAttendance });

        gateRevision += 1;
        pendingScans.push(
          ...added.map(entry => ({
            entry,
            payload: null,
            scannedAt: entry.timestamp,
          })),
        );
        scheduleGateDbFlush().catch(() => undefined);
      },

      clearHistory: () => {
        set({
          attendanceByWorker: {},
          activityLog: [],
          usedPasses: {},
          storageError: null,
        });
        gateRevision += 1;
        pendingClear = true;
        pendingScans = [];
        scheduleGateDbFlush().catch(() => undefined);
      },

      setHasHydrated: (hydrated: boolean) => {
        set({ hasHydrated: hydrated });
      },

      setStorageError: (error: string | null) => {
        set({ storageError: error });
      },
    }),
    {
      name: 'gatepass-gate-storage',
      storage: createJSONStorage(() => AsyncStorage),
      // Only persist attendance status and activity history
      partialize: state => ({
        attendanceByWorker: state.attendanceByWorker,
        activityLog: state.activityLog,
      }),
      onRehydrateStorage: () => (_state, error) => {
        // When loading fails, `_state` is undefined, so update the store
        // directly. Otherwise the Activity Log would show a spinner forever.
        useGateStore.setState({
          hasHydrated: true,
          storageError: error
            ? error instanceof Error
              ? error.message
              : 'Failed to load saved attendance history.'
            : null,
        });
      },
    },
  ),
);
