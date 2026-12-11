import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import {
  SAMPLE_CURRENT_WORKER,
  SAMPLE_EMPLOYEE_DIRECTORY,
} from '../constants/config';
import {
  ActivityLogEntry,
  AttendanceAction,
  AttendanceStatus,
  EmployeeProfile,
  QrPassPayload,
} from '../types/gatepass';

/** Keep the saved log small enough for fast AsyncStorage reads. */
export const MAX_ACTIVITY_LOG_ENTRIES = 500;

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

  recordAccessScan: (payload: QrPassPayload, now?: number) => ActivityLogEntry;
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

        const knownWorker = SAMPLE_EMPLOYEE_DIRECTORY[payload.workerId];
        const entry: ActivityLogEntry = {
          id: `${payload.workerId}-${now}-${Math.random()
            .toString(36)
            .slice(2, 7)}`,
          workerId: payload.workerId,
          workerName: knownWorker?.name,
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

        return entry;
      },

      clearHistory: () => {
        set({
          attendanceByWorker: {},
          activityLog: [],
          usedPasses: {},
          storageError: null,
        });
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
