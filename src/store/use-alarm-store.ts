import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { SAMPLE_EMPLOYEE_DIRECTORY } from '../constants/config';
import {
  EmergencyAlarm,
  EvacuationEventStatus,
  MarkedSafeEntry,
  MarkSafeStatus,
  MqttConnectionStatus,
  RawEvacuationPayload,
  RawMarkSafePayload,
} from '../types/gatepass';

export const DEFAULT_ALARM_MESSAGE =
  'Evacuate the site immediately and go to your assembly point.';

export const ALARM_STORAGE_KEY = 'gatepass-alarm-storage';
export const MAX_SEEN_ALARM_IDS = 200;
export const MAX_MARKED_SAFE_WORKERS = 200;

export type ReceiveAlarmOutcome =
  | 'activated'
  | 'queued'
  | 'duplicate'
  | 'stale'
  | 'cleared'
  | 'invalid';

export interface SafeConfirmationRecord {
  alarmId: string;
  workerId: string;
  time: number;
}

export interface AlarmState {
  activeAlarm: EmergencyAlarm | null;
  alarmQueue: EmergencyAlarm[];
  seenAlarmIds: string[];
  confirmedAlarms: SafeConfirmationRecord[];
  markedSafeWorkers: MarkedSafeEntry[];
  isManagerEvacuationActive: boolean;
  lastProcessedSequence: number | null;
  lastProcessedIssuedAt: number | null;
  lastClearedAt: number | null;
  hasHydrated: boolean;
  mqttStatus: MqttConnectionStatus;
  mqttError: string | null;
  markSafeStatus: MarkSafeStatus;
  markSafeError: string | null;
  lastSafeConfirmedAt: number | null;

  receiveAlarm: (
    raw: RawEvacuationPayload,
    receivedAt?: number,
  ) => ReceiveAlarmOutcome;
  receiveSafeReport: (raw: RawMarkSafePayload, receivedAt?: number) => boolean;
  startManagerEvacuation: () => void;
  setMqttStatus: (status: MqttConnectionStatus, error?: string | null) => void;
  setMarkSafePublishing: () => void;
  setMarkSafeConfirmed: (workerId: string, time: number) => void;
  setMarkSafeFailed: (error: string) => void;
  advanceAlarmQueue: () => void;
  clearEvacuation: (clearedAt?: number) => void;
  resetAlarms: () => void;
}

function logStoreDecision(
  alarmId: string,
  sequence: number | undefined,
  outcome: ReceiveAlarmOutcome,
): void {
  if (!__DEV__) {
    return;
  }
  const decision =
    outcome === 'activated' || outcome === 'queued' ? 'accepted' : outcome;
  console.log(
    `[AlarmStore][decision] alarmId=${alarmId} sequence=${
      sequence ?? 'none'
    } decision=${decision} outcome=${outcome}`,
  );
}

function parseOptionalString(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim().length > 0) {
    return value.trim();
  }
  return undefined;
}

function resolveWorkerDisplayName(
  workerId: string,
  rawName?: string,
): string | undefined {
  if (rawName) {
    return rawName;
  }
  const directoryName = SAMPLE_EMPLOYEE_DIRECTORY[workerId]?.name;
  return directoryName
    ? directoryName.replace(/\s*\(Sample\)/u, '')
    : undefined;
}

function parseOptionalFiniteNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  return undefined;
}

function parseEventStatus(value: unknown): EvacuationEventStatus {
  return value === 'CLEARED' ? 'CLEARED' : 'ACTIVE';
}

function appendSeenId(seenIds: string[], alarmId: string): string[] {
  if (seenIds.includes(alarmId)) {
    return seenIds;
  }
  const next = [...seenIds, alarmId];
  return next.length > MAX_SEEN_ALARM_IDS
    ? next.slice(next.length - MAX_SEEN_ALARM_IDS)
    : next;
}

function isStaleEvent(params: {
  status: EvacuationEventStatus;
  sequence?: number;
  issuedAt?: number;
  lastProcessedSequence: number | null;
  lastProcessedIssuedAt: number | null;
  lastClearedAt: number | null;
}): boolean {
  const {
    status,
    sequence,
    issuedAt,
    lastProcessedSequence,
    lastProcessedIssuedAt,
    lastClearedAt,
  } = params;

  // Primary ordering guard when sequence numbers are available.
  if (sequence !== undefined && lastProcessedSequence !== null) {
    if (status === 'ACTIVE' && sequence <= lastProcessedSequence) {
      return true;
    }
    if (status === 'CLEARED' && sequence < lastProcessedSequence) {
      return true;
    }
    // Even if sequence advances, reject an ACTIVE payload issued before a clear
    // when sequence didn't strictly advance past it (already covered above).
    return false;
  }

  // Fallback ordering guard using issuedAt timestamps.
  if (issuedAt !== undefined) {
    if (
      status === 'ACTIVE' &&
      lastClearedAt !== null &&
      issuedAt <= lastClearedAt
    ) {
      return true;
    }
    if (lastProcessedIssuedAt !== null && issuedAt < lastProcessedIssuedAt) {
      return true;
    }
  }

  return false;
}

export const useAlarmStore = create<AlarmState>()(
  persist(
    (set, get) => ({
      activeAlarm: null,
      alarmQueue: [],
      seenAlarmIds: [],
      confirmedAlarms: [],
      markedSafeWorkers: [],
      isManagerEvacuationActive: false,
      lastProcessedSequence: null,
      lastProcessedIssuedAt: null,
      lastClearedAt: null,
      hasHydrated: false,
      mqttStatus: 'disconnected',
      mqttError: null,
      markSafeStatus: 'idle',
      markSafeError: null,
      lastSafeConfirmedAt: null,

      receiveAlarm: (raw, receivedAt = Date.now()) => {
        // Accept "ALARM001" or 1 (MQTTX users often type numbers).
        const rawId =
          typeof raw.alarmId === 'number' && Number.isFinite(raw.alarmId)
            ? String(raw.alarmId)
            : raw.alarmId;
        if (typeof rawId !== 'string' || rawId.trim().length === 0) {
          return 'invalid';
        }

        const alarmId = rawId.trim();
        const sequence = parseOptionalFiniteNumber(raw.sequence);
        const issuedAt = parseOptionalFiniteNumber(raw.issuedAt);
        const status = parseEventStatus(raw.status);
        const triggeredBy = parseOptionalString(raw.triggeredBy);

        const {
          seenAlarmIds,
          activeAlarm,
          alarmQueue,
          lastProcessedSequence,
          lastProcessedIssuedAt,
          lastClearedAt,
        } = get();

        // Deduplicate repeated / retained ACTIVE alarms by alarmId.
        if (status === 'ACTIVE' && seenAlarmIds.includes(alarmId)) {
          logStoreDecision(alarmId, sequence, 'duplicate');
          return 'duplicate';
        }

        // Reject out-of-order or stale events using sequence and issuedAt.
        if (
          isStaleEvent({
            status,
            sequence,
            issuedAt,
            lastProcessedSequence,
            lastProcessedIssuedAt,
            lastClearedAt,
          })
        ) {
          logStoreDecision(alarmId, sequence, 'stale');
          return 'stale';
        }

        const nextSequence =
          sequence !== undefined
            ? lastProcessedSequence !== null
              ? Math.max(lastProcessedSequence, sequence)
              : sequence
            : lastProcessedSequence;
        const nextIssuedAt =
          issuedAt !== undefined
            ? lastProcessedIssuedAt !== null
              ? Math.max(lastProcessedIssuedAt, issuedAt)
              : issuedAt
            : lastProcessedIssuedAt;

        if (status === 'CLEARED') {
          const clearedTimestamp = issuedAt ?? receivedAt;
          const remainingQueue = alarmQueue.filter(
            item => item.alarmId !== alarmId,
          );
          const clearActive =
            activeAlarm === null || activeAlarm.alarmId === alarmId;
          const nextActive = clearActive
            ? remainingQueue[0] ?? null
            : activeAlarm;
          const finalQueue = clearActive
            ? remainingQueue.slice(1)
            : remainingQueue;

          set({
            activeAlarm: nextActive,
            alarmQueue: finalQueue,
            seenAlarmIds: appendSeenId(seenAlarmIds, alarmId),
            isManagerEvacuationActive:
              nextActive === null ? false : get().isManagerEvacuationActive,
            markedSafeWorkers:
              nextActive === null ? [] : get().markedSafeWorkers,
            lastProcessedSequence: nextSequence,
            lastProcessedIssuedAt: nextIssuedAt,
            lastClearedAt:
              lastClearedAt !== null
                ? Math.max(lastClearedAt, clearedTimestamp)
                : clearedTimestamp,
            markSafeStatus: clearActive ? 'idle' : get().markSafeStatus,
            markSafeError: clearActive ? null : get().markSafeError,
            lastSafeConfirmedAt: clearActive ? null : get().lastSafeConfirmedAt,
          });
          logStoreDecision(alarmId, sequence, 'cleared');
          return 'cleared';
        }

        // An evacuation alarm must never be dropped just because the text is
        // missing, so fall back to a safe default instruction.
        const message =
          typeof raw.message === 'string' && raw.message.trim().length > 0
            ? raw.message.trim()
            : DEFAULT_ALARM_MESSAGE;

        const nextAlarm: EmergencyAlarm = {
          alarmId,
          message,
          receivedAt,
          ...(sequence !== undefined ? { sequence } : {}),
          ...(issuedAt !== undefined ? { issuedAt } : {}),
          ...(triggeredBy !== undefined ? { triggeredBy } : {}),
        };

        const updatedSeenIds = appendSeenId(seenAlarmIds, alarmId);

        // FIFO queue when another alarm is already displayed.
        if (activeAlarm === null) {
          set({
            activeAlarm: nextAlarm,
            seenAlarmIds: updatedSeenIds,
            lastProcessedSequence: nextSequence,
            lastProcessedIssuedAt: nextIssuedAt,
            markSafeStatus: 'idle',
            markSafeError: null,
            lastSafeConfirmedAt: null,
          });
          logStoreDecision(alarmId, sequence, 'activated');
          return 'activated';
        }

        set({
          alarmQueue: [...alarmQueue, nextAlarm],
          seenAlarmIds: updatedSeenIds,
          lastProcessedSequence: nextSequence,
          lastProcessedIssuedAt: nextIssuedAt,
        });
        logStoreDecision(alarmId, sequence, 'queued');
        return 'queued';
      },

      receiveSafeReport: (raw, receivedAt = Date.now()) => {
        const rawWorkerId =
          typeof raw.workerId === 'number' && Number.isFinite(raw.workerId)
            ? String(raw.workerId)
            : raw.workerId;
        if (
          typeof rawWorkerId !== 'string' ||
          rawWorkerId.trim().length === 0
        ) {
          return false;
        }

        const workerId = rawWorkerId.trim();
        const providedName =
          parseOptionalString(raw.workerName) ?? parseOptionalString(raw.name);
        const workerName = resolveWorkerDisplayName(workerId, providedName);
        const time =
          parseOptionalFiniteNumber(raw.time) ??
          parseOptionalFiniteNumber(raw.timestamp) ??
          receivedAt;

        const nextEntry: MarkedSafeEntry = {
          workerId,
          ...(workerName !== undefined ? { workerName } : {}),
          time,
        };

        set(state => {
          const withoutDuplicate = state.markedSafeWorkers.filter(
            entry => entry.workerId !== workerId,
          );
          const merged = [nextEntry, ...withoutDuplicate]
            .sort((a, b) => b.time - a.time)
            .slice(0, MAX_MARKED_SAFE_WORKERS);
          return { markedSafeWorkers: merged };
        });

        return true;
      },

      startManagerEvacuation: () => {
        set({ isManagerEvacuationActive: true });
      },

      setMqttStatus: (status, error = null) => {
        set({
          mqttStatus: status,
          mqttError: error,
        });
      },

      setMarkSafePublishing: () => {
        set({
          markSafeStatus: 'publishing',
          markSafeError: null,
        });
      },

      setMarkSafeConfirmed: (workerId, time) => {
        const activeAlarm = get().activeAlarm;
        set(state => ({
          markSafeStatus: 'confirmed',
          markSafeError: null,
          lastSafeConfirmedAt: time,
          confirmedAlarms: activeAlarm
            ? [
                { alarmId: activeAlarm.alarmId, workerId, time },
                ...state.confirmedAlarms,
              ]
            : state.confirmedAlarms,
        }));
      },

      setMarkSafeFailed: error => {
        set({
          markSafeStatus: 'failed',
          markSafeError: error,
        });
      },

      advanceAlarmQueue: () => {
        const { alarmQueue, markSafeStatus } = get();
        // Only allow moving past the active alarm once broker ACK is confirmed.
        if (markSafeStatus !== 'confirmed') {
          return;
        }

        if (alarmQueue.length > 0) {
          const [nextAlarm, ...remainingQueue] = alarmQueue;
          set({
            activeAlarm: nextAlarm,
            alarmQueue: remainingQueue,
            markSafeStatus: 'idle',
            markSafeError: null,
            lastSafeConfirmedAt: null,
          });
          return;
        }

        set({
          activeAlarm: null,
          markSafeStatus: 'idle',
          markSafeError: null,
          lastSafeConfirmedAt: null,
        });
      },

      clearEvacuation: (clearedAt = Date.now()) => {
        set(state => ({
          activeAlarm: null,
          alarmQueue: [],
          isManagerEvacuationActive: false,
          markedSafeWorkers: [],
          lastClearedAt:
            state.lastClearedAt !== null
              ? Math.max(state.lastClearedAt, clearedAt)
              : clearedAt,
          markSafeStatus: 'idle',
          markSafeError: null,
          lastSafeConfirmedAt: null,
        }));
      },

      resetAlarms: () => {
        set({
          activeAlarm: null,
          alarmQueue: [],
          seenAlarmIds: [],
          confirmedAlarms: [],
          markedSafeWorkers: [],
          isManagerEvacuationActive: false,
          lastProcessedSequence: null,
          lastProcessedIssuedAt: null,
          lastClearedAt: null,
          markSafeStatus: 'idle',
          markSafeError: null,
          lastSafeConfirmedAt: null,
        });
      },
    }),
    {
      name: ALARM_STORAGE_KEY,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: state => ({
        activeAlarm: state.activeAlarm,
        alarmQueue: state.alarmQueue,
        seenAlarmIds: state.seenAlarmIds,
        confirmedAlarms: state.confirmedAlarms,
        markedSafeWorkers: state.markedSafeWorkers,
        isManagerEvacuationActive: state.isManagerEvacuationActive,
        lastProcessedSequence: state.lastProcessedSequence,
        lastProcessedIssuedAt: state.lastProcessedIssuedAt,
        lastClearedAt: state.lastClearedAt,
      }),
      onRehydrateStorage: () => () => {
        useAlarmStore.setState({ hasHydrated: true });
      },
    },
  ),
);
