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

export interface GateState {
  currentWorker: EmployeeProfile;
  attendanceByWorker: Record<string, AttendanceStatus>;
  activityLog: ActivityLogEntry[];
  hasHydrated: boolean;
  storageError: string | null;

  recordAccessScan: (
    payload: QrPassPayload,
    now?: number,
  ) => ActivityLogEntry;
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
      hasHydrated: false,
      storageError: null,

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
          id: `${payload.workerId}-${now}-${Math.random().toString(36).slice(2, 7)}`,
          workerId: payload.workerId,
          workerName: knownWorker?.name,
          siteId: payload.siteId,
          action,
          timestamp: now,
          result: 'ALLOWED',
        };

        set(state => ({
          attendanceByWorker: {
            ...state.attendanceByWorker,
            [payload.workerId]: nextStatus,
          },
          // Keep newest activity first
          activityLog: [entry, ...state.activityLog],
          storageError: null,
        }));

        return entry;
      },

      clearHistory: () => {
        set({
          attendanceByWorker: {},
          activityLog: [],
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
      onRehydrateStorage: () => (state, error) => {
        if (error) {
          state?.setStorageError(
            error instanceof Error
              ? error.message
              : 'Failed to load saved attendance history.',
          );
        }
        state?.setHasHydrated(true);
      },
    },
  ),
);
