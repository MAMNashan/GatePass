import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import {
  evacuationHistoryRepository,
  evacuationQrTokenRepository,
  findCachedProfileByWorkerId,
} from '../db';
import {
  EvacuationEndPayload,
  EvacuationPhase,
  EvacuationTransition,
} from '../types/evacuation';
import {
  EmergencyAlarm,
  EvacuationEventStatus,
  MarkedSafeEntry,
  MarkSafeStatus,
  MqttConnectionStatus,
  RawEvacuationPayload,
  RawMarkSafePayload,
  SafeConfirmation,
} from '../types/gatepass';
import { parseMarkSafeMethod } from '../utils/mark-safe-method';

export const DEFAULT_ALARM_MESSAGE =
  'Evacuate the site immediately and go to your assembly point.';

export const ALARM_STORAGE_KEY = 'gatepass-alarm-storage';
export const MAX_SEEN_ALARM_IDS = 200;
export const MAX_MARKED_SAFE_WORKERS = 200;

let alarmDbQueue: Promise<void> = Promise.resolve();

function enqueueAlarmDbWrite(task: () => Promise<unknown>): void {
  alarmDbQueue = alarmDbQueue
    .then(async () => {
      await task();
    })
    .catch(() => undefined);
}

export async function flushAlarmDatabaseWrites(): Promise<void> {
  await alarmDbQueue;
}

export type ReceiveAlarmOutcome =
  | 'activated'
  | 'queued'
  | 'duplicate'
  | 'stale'
  | 'cleared'
  | 'invalid';

export type AlarmGuardReason =
  | 'accepted'
  | 'cleared'
  | 'ignored_duplicate'
  | 'ignored_out_of_order'
  | 'invalid';

export interface AlarmGuardDecision {
  alarmId: string;
  sequence: number | null;
  issuedAt: number | null;
  reason: AlarmGuardReason;
  outcome: ReceiveAlarmOutcome;
  decidedAt: number;
}

export const MAX_GUARD_DECISIONS = 20;

export function mapOutcomeToGuardReason(
  outcome: ReceiveAlarmOutcome,
): AlarmGuardReason {
  switch (outcome) {
    case 'activated':
    case 'queued':
      return 'accepted';
    case 'duplicate':
      return 'ignored_duplicate';
    case 'stale':
      return 'ignored_out_of_order';
    case 'cleared':
      return 'cleared';
    case 'invalid':
      return 'invalid';
  }
}

export interface AlarmState {
  activeAlarm: EmergencyAlarm | null;
  alarmQueue: EmergencyAlarm[];
  seenAlarmIds: string[];
  confirmedAlarms: SafeConfirmation[];
  /** Alarms closed after being marked safe, so a restart keeps them closed. */
  exitedAlarmIds: string[];
  markedSafeWorkers: MarkedSafeEntry[];
  isManagerEvacuationActive: boolean;
  /** How far the last evacuation is from being over, or null. */
  evacuationTransition: EvacuationTransition | null;
  /** An all-clear the broker has not accepted yet. */
  pendingEvacuationEnd: EvacuationEndPayload | null;
  lastProcessedSequence: number | null;
  lastProcessedIssuedAt: number | null;
  lastClearedAt: number | null;
  lastGuardDecision: AlarmGuardDecision | null;
  guardDecisions: AlarmGuardDecision[];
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
  /** A manager checked this phone's worker in at the assembly point. */
  receiveSafeConfirmation: (confirmation: SafeConfirmation) => void;
  hydrateFromDatabase: () => Promise<void>;
  startManagerEvacuation: () => void;
  setMqttStatus: (status: MqttConnectionStatus, error?: string | null) => void;
  setMarkSafePublishing: () => void;
  setMarkSafeConfirmed: (workerId: string, time: number) => void;
  setMarkSafeFailed: (error: string) => void;
  advanceAlarmQueue: () => void;
  clearEvacuation: (clearedAt?: number) => void;
  /** The all-clear was shown, so return to the normal app. */
  finishEvacuationClearing: () => void;
  resetAlarms: () => void;
}

export function getEvacuationPhase(
  state: Pick<
    AlarmState,
    'activeAlarm' | 'isManagerEvacuationActive' | 'evacuationTransition'
  >,
): EvacuationPhase | null {
  if (state.activeAlarm || state.isManagerEvacuationActive) {
    return 'active';
  }
  return state.evacuationTransition?.phase ?? null;
}

function buildGuardDecision(params: {
  alarmId: string;
  sequence: number | undefined;
  issuedAt: number | undefined;
  outcome: ReceiveAlarmOutcome;
  decidedAt: number;
}): AlarmGuardDecision {
  return {
    alarmId: params.alarmId,
    sequence: params.sequence ?? null,
    issuedAt: params.issuedAt ?? null,
    reason: mapOutcomeToGuardReason(params.outcome),
    outcome: params.outcome,
    decidedAt: params.decidedAt,
  };
}

function appendGuardDecision(
  decisions: readonly AlarmGuardDecision[],
  next: AlarmGuardDecision,
): AlarmGuardDecision[] {
  return [next, ...decisions].slice(0, MAX_GUARD_DECISIONS);
}

function logStoreDecision(decision: AlarmGuardDecision): void {
  if (!__DEV__) {
    return;
  }
  console.log(
    `[AlarmStore][decision] alarmId=${decision.alarmId} sequence=${
      decision.sequence ?? 'none'
    } issuedAt=${decision.issuedAt ?? 'none'} decision=${
      decision.reason
    } outcome=${decision.outcome}`,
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
  return findCachedProfileByWorkerId(workerId)?.name;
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

function mergeSafeEntries(
  entries: readonly MarkedSafeEntry[],
  activeAlarmId?: string,
): MarkedSafeEntry[] {
  const byKey = new Map<string, MarkedSafeEntry>();
  for (const entry of entries) {
    const entryAlarmId = entry.alarmId ?? activeAlarmId;
    if (activeAlarmId && entryAlarmId && entryAlarmId !== activeAlarmId) {
      continue;
    }
    const key = `${entryAlarmId ?? 'active'}:${entry.workerId}`;
    const existing = byKey.get(key);
    if (!existing || entry.time >= existing.time) {
      byKey.set(key, {
        ...(entryAlarmId !== undefined ? { alarmId: entryAlarmId } : {}),
        workerId: entry.workerId,
        ...(entry.workerName !== undefined
          ? { workerName: entry.workerName }
          : existing?.workerName !== undefined
          ? { workerName: existing.workerName }
          : {}),
        time: entry.time,
        ...(entry.method !== undefined ? { method: entry.method } : {}),
      });
    }
  }
  return Array.from(byKey.values())
    .sort((a, b) => b.time - a.time)
    .slice(0, MAX_MARKED_SAFE_WORKERS);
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

/** Keeps the first confirmation of each worker for each alarm. */
function addConfirmation(
  confirmations: SafeConfirmation[],
  next: SafeConfirmation,
): SafeConfirmation[] {
  const isKnown = confirmations.some(
    item => item.alarmId === next.alarmId && item.workerId === next.workerId,
  );
  return isKnown ? confirmations : [next, ...confirmations];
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
      exitedAlarmIds: [],
      markedSafeWorkers: [],
      isManagerEvacuationActive: false,
      evacuationTransition: null,
      pendingEvacuationEnd: null,
      lastProcessedSequence: null,
      lastProcessedIssuedAt: null,
      lastClearedAt: null,
      lastGuardDecision: null,
      guardDecisions: [],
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
          exitedAlarmIds,
          lastProcessedSequence,
          lastProcessedIssuedAt,
          lastClearedAt,
        } = get();

        // Deduplicate repeated / retained ACTIVE alarms by alarmId.
        if (status === 'ACTIVE' && seenAlarmIds.includes(alarmId)) {
          const decision = buildGuardDecision({
            alarmId,
            sequence,
            issuedAt,
            outcome: 'duplicate',
            decidedAt: receivedAt,
          });
          set(state => ({
            lastGuardDecision: decision,
            guardDecisions: appendGuardDecision(state.guardDecisions, decision),
          }));
          logStoreDecision(decision);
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
          const decision = buildGuardDecision({
            alarmId,
            sequence,
            issuedAt,
            outcome: 'stale',
            decidedAt: receivedAt,
          });
          set(state => ({
            lastGuardDecision: decision,
            guardDecisions: appendGuardDecision(state.guardDecisions, decision),
          }));
          logStoreDecision(decision);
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
          const endsSite = raw.scope === 'SITE';
          const isEnded = (id: string) => endsSite || id === alarmId;
          const remainingQueue = alarmQueue.filter(
            item => !isEnded(item.alarmId),
          );
          const clearActive =
            activeAlarm === null || isEnded(activeAlarm.alarmId);
          const nextActive = clearActive
            ? remainingQueue[0] ?? null
            : activeAlarm;
          const finalQueue = clearActive
            ? remainingQueue.slice(1)
            : remainingQueue;
          // Workers already marked safe are waiting for the all-clear too. The
          // broker repeats it on every reconnect, so show it only once.
          const isOver =
            nextActive === null &&
            (activeAlarm !== null || exitedAlarmIds.some(isEnded));
          const endedAlarmIds = new Set([
            alarmId,
            ...[activeAlarm, ...alarmQueue].flatMap(item =>
              item && isEnded(item.alarmId) ? [item.alarmId] : [],
            ),
          ]);

          const clearedDecision = buildGuardDecision({
            alarmId,
            sequence,
            issuedAt,
            outcome: 'cleared',
            decidedAt: receivedAt,
          });
          set(state => ({
            activeAlarm: nextActive,
            alarmQueue: finalQueue,
            seenAlarmIds: appendSeenId(seenAlarmIds, alarmId),
            exitedAlarmIds: exitedAlarmIds.filter(id => !isEnded(id)),
            // A repeated all-clear must not end an evacuation started offline.
            isManagerEvacuationActive: isOver
              ? false
              : state.isManagerEvacuationActive,
            markedSafeWorkers: isOver ? [] : state.markedSafeWorkers,
            evacuationTransition: isOver
              ? { phase: 'clearing', alarmId, endedAt: clearedTimestamp }
              : state.evacuationTransition,
            lastProcessedSequence: nextSequence,
            lastProcessedIssuedAt: nextIssuedAt,
            lastClearedAt:
              lastClearedAt !== null
                ? Math.max(lastClearedAt, clearedTimestamp)
                : clearedTimestamp,
            lastGuardDecision: clearedDecision,
            guardDecisions: appendGuardDecision(
              state.guardDecisions,
              clearedDecision,
            ),
            markSafeStatus: clearActive ? 'idle' : state.markSafeStatus,
            markSafeError: clearActive ? null : state.markSafeError,
            lastSafeConfirmedAt: clearActive ? null : state.lastSafeConfirmedAt,
          }));
          logStoreDecision(clearedDecision);
          enqueueAlarmDbWrite(async () => {
            if (endsSite) {
              await evacuationHistoryRepository.markAllActiveCleared(
                clearedTimestamp,
              );
            } else {
              await evacuationHistoryRepository.markCleared(
                alarmId,
                clearedTimestamp,
              );
            }
            for (const endedId of endedAlarmIds) {
              await evacuationQrTokenRepository.revokeEvacuationTokensForAlarm(
                endedId,
              );
            }
          });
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

        enqueueAlarmDbWrite(() =>
          evacuationHistoryRepository.recordEvacuation({
            alarmId: nextAlarm.alarmId,
            message: nextAlarm.message,
            status: 'ACTIVE',
            sequence: nextAlarm.sequence,
            triggeredBy: nextAlarm.triggeredBy,
            issuedAt: nextAlarm.issuedAt,
            receivedAt: nextAlarm.receivedAt,
          }),
        );

        // FIFO queue when another alarm is already displayed.
        if (activeAlarm === null) {
          const decision = buildGuardDecision({
            alarmId,
            sequence,
            issuedAt,
            outcome: 'activated',
            decidedAt: receivedAt,
          });
          set(state => ({
            activeAlarm: nextAlarm,
            evacuationTransition: null,
            // An older all-clear must not replace this alarm on the broker.
            pendingEvacuationEnd: null,
            seenAlarmIds: updatedSeenIds,
            markedSafeWorkers: mergeSafeEntries(
              state.markedSafeWorkers,
              nextAlarm.alarmId,
            ),
            lastProcessedSequence: nextSequence,
            lastProcessedIssuedAt: nextIssuedAt,
            lastGuardDecision: decision,
            guardDecisions: appendGuardDecision(state.guardDecisions, decision),
            markSafeStatus: 'idle',
            markSafeError: null,
            lastSafeConfirmedAt: null,
          }));
          logStoreDecision(decision);
          return 'activated';
        }

        const queuedDecision = buildGuardDecision({
          alarmId,
          sequence,
          issuedAt,
          outcome: 'queued',
          decidedAt: receivedAt,
        });
        set(state => ({
          alarmQueue: [...alarmQueue, nextAlarm],
          seenAlarmIds: updatedSeenIds,
          lastProcessedSequence: nextSequence,
          lastProcessedIssuedAt: nextIssuedAt,
          lastGuardDecision: queuedDecision,
          guardDecisions: appendGuardDecision(
            state.guardDecisions,
            queuedDecision,
          ),
        }));
        logStoreDecision(queuedDecision);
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

        const rawAlarmId =
          typeof raw.alarmId === 'number' && Number.isFinite(raw.alarmId)
            ? String(raw.alarmId)
            : raw.alarmId;
        const payloadAlarmId = parseOptionalString(rawAlarmId);
        const activeAlarmId = get().activeAlarm?.alarmId;

        // Ignore safe reports targeting a different evacuation than the active one.
        if (
          payloadAlarmId &&
          activeAlarmId &&
          payloadAlarmId !== activeAlarmId
        ) {
          return false;
        }

        const effectiveAlarmId = payloadAlarmId ?? activeAlarmId;
        const workerId = rawWorkerId.trim();
        const providedName =
          parseOptionalString(raw.workerName) ?? parseOptionalString(raw.name);
        const workerName = resolveWorkerDisplayName(workerId, providedName);
        const time =
          parseOptionalFiniteNumber(raw.timestamp) ??
          parseOptionalFiniteNumber(raw.time) ??
          receivedAt;

        const method = parseMarkSafeMethod(raw.method);
        const nextEntry: MarkedSafeEntry = {
          ...(effectiveAlarmId !== undefined
            ? { alarmId: effectiveAlarmId }
            : {}),
          workerId,
          ...(workerName !== undefined ? { workerName } : {}),
          time,
          ...(method !== undefined ? { method } : {}),
        };

        set(state => ({
          markedSafeWorkers: mergeSafeEntries(
            [nextEntry, ...state.markedSafeWorkers],
            activeAlarmId,
          ),
        }));

        if (effectiveAlarmId) {
          enqueueAlarmDbWrite(() =>
            evacuationHistoryRepository.recordSafeWorker(
              effectiveAlarmId,
              nextEntry,
            ),
          );
        }

        return true;
      },

      receiveSafeConfirmation: confirmation => {
        const { activeAlarm, setMarkSafeConfirmed } = get();
        if (activeAlarm?.alarmId === confirmation.alarmId) {
          setMarkSafeConfirmed(confirmation.workerId, confirmation.time);
          return;
        }
        // Queued or not yet received: applies once that alarm is shown.
        set(state => ({
          confirmedAlarms: addConfirmation(state.confirmedAlarms, confirmation),
        }));
      },

      hydrateFromDatabase: async () => {
        try {
          const { activeAlarm, seenAlarmIds } = get();
          if (activeAlarm) {
            const dbRecord = await evacuationHistoryRepository.findByAlarmId(
              activeAlarm.alarmId,
            );
            if (dbRecord && dbRecord.status === 'ACTIVE') {
              set(state => ({
                markedSafeWorkers: mergeSafeEntries(
                  [...state.markedSafeWorkers, ...dbRecord.safeWorkers],
                  activeAlarm.alarmId,
                ),
              }));
            }
            return;
          }

          const latestActive =
            await evacuationHistoryRepository.findLatestActive();
          if (
            !latestActive ||
            get().exitedAlarmIds.includes(latestActive.alarmId)
          ) {
            return;
          }
          // Read now: an all-clear may have arrived during the database read.
          const { lastClearedAt } = get();
          if (
            lastClearedAt !== null &&
            latestActive.receivedAt <= lastClearedAt
          ) {
            return;
          }

          const restoredAlarm: EmergencyAlarm = {
            alarmId: latestActive.alarmId,
            message: latestActive.message,
            receivedAt: latestActive.receivedAt,
            ...(latestActive.sequence !== null
              ? { sequence: latestActive.sequence }
              : {}),
            ...(latestActive.issuedAt !== null
              ? { issuedAt: latestActive.issuedAt }
              : {}),
            ...(latestActive.triggeredBy !== null
              ? { triggeredBy: latestActive.triggeredBy }
              : {}),
          };

          set(state => ({
            activeAlarm: restoredAlarm,
            seenAlarmIds: appendSeenId(seenAlarmIds, restoredAlarm.alarmId),
            markedSafeWorkers: mergeSafeEntries(
              [...state.markedSafeWorkers, ...latestActive.safeWorkers],
              restoredAlarm.alarmId,
            ),
            lastProcessedSequence:
              restoredAlarm.sequence !== undefined
                ? state.lastProcessedSequence !== null
                  ? Math.max(
                      state.lastProcessedSequence,
                      restoredAlarm.sequence,
                    )
                  : restoredAlarm.sequence
                : state.lastProcessedSequence,
            lastProcessedIssuedAt:
              restoredAlarm.issuedAt !== undefined
                ? state.lastProcessedIssuedAt !== null
                  ? Math.max(
                      state.lastProcessedIssuedAt,
                      restoredAlarm.issuedAt,
                    )
                  : restoredAlarm.issuedAt
                : state.lastProcessedIssuedAt,
          }));
        } catch {
          // Keep existing in-memory / AsyncStorage state if DB read fails.
        }
      },

      startManagerEvacuation: () => {
        set({
          isManagerEvacuationActive: true,
          evacuationTransition: null,
          pendingEvacuationEnd: null,
        });
      },

      setMqttStatus: (status, error = null) => {
        set({
          mqttStatus: status,
          mqttError: error,
        });
      },

      setMarkSafePublishing: () => {
        if (get().markSafeStatus === 'confirmed') {
          return;
        }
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
            ? addConfirmation(state.confirmedAlarms, {
                alarmId: activeAlarm.alarmId,
                workerId,
                time,
              })
            : state.confirmedAlarms,
        }));
      },

      setMarkSafeFailed: error => {
        // A manager may confirm the worker while their own report is failing.
        if (get().markSafeStatus === 'confirmed') {
          return;
        }
        set({
          markSafeStatus: 'failed',
          markSafeError: error,
        });
      },

      advanceAlarmQueue: () => {
        const { activeAlarm, alarmQueue, exitedAlarmIds, markSafeStatus } =
          get();
        // Only allow moving past the active alarm once broker ACK is confirmed.
        if (markSafeStatus !== 'confirmed') {
          return;
        }

        if (activeAlarm) {
          set({
            exitedAlarmIds: appendSeenId(exitedAlarmIds, activeAlarm.alarmId),
          });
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
        const alarmIdsToRevoke = [
          ...(get().activeAlarm ? [get().activeAlarm!.alarmId] : []),
          ...get().alarmQueue.map(item => item.alarmId),
        ];
        set(state => ({
          activeAlarm: null,
          alarmQueue: [],
          exitedAlarmIds: [],
          isManagerEvacuationActive: false,
          evacuationTransition:
            getEvacuationPhase(state) === 'active'
              ? {
                  phase: 'clearing',
                  alarmId: state.activeAlarm?.alarmId ?? null,
                  endedAt: clearedAt,
                }
              : state.evacuationTransition,
          markedSafeWorkers: [],
          lastClearedAt:
            state.lastClearedAt !== null
              ? Math.max(state.lastClearedAt, clearedAt)
              : clearedAt,
          markSafeStatus: 'idle',
          markSafeError: null,
          lastSafeConfirmedAt: null,
        }));
        enqueueAlarmDbWrite(async () => {
          await evacuationHistoryRepository.markAllActiveCleared(clearedAt);
          for (const alarmId of alarmIdsToRevoke) {
            await evacuationQrTokenRepository.revokeEvacuationTokensForAlarm(
              alarmId,
            );
          }
          await evacuationQrTokenRepository.revokeAllActiveEvacuationTokens();
        });
      },

      finishEvacuationClearing: () => {
        const { evacuationTransition } = get();
        if (evacuationTransition) {
          set({
            evacuationTransition: { ...evacuationTransition, phase: 'ended' },
          });
        }
      },

      resetAlarms: () => {
        set({
          activeAlarm: null,
          alarmQueue: [],
          seenAlarmIds: [],
          confirmedAlarms: [],
          exitedAlarmIds: [],
          markedSafeWorkers: [],
          isManagerEvacuationActive: false,
          evacuationTransition: null,
          pendingEvacuationEnd: null,
          lastProcessedSequence: null,
          lastProcessedIssuedAt: null,
          lastClearedAt: null,
          lastGuardDecision: null,
          guardDecisions: [],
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
        exitedAlarmIds: state.exitedAlarmIds,
        markedSafeWorkers: state.markedSafeWorkers,
        isManagerEvacuationActive: state.isManagerEvacuationActive,
        pendingEvacuationEnd: state.pendingEvacuationEnd,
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
