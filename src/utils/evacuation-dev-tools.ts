import { DevSettings } from 'react-native';
import { stopAlarmSound } from '../api/services/alarm-sound';
import {
  EvacuationAuditSummary,
  listEvacuationAuditSummaries,
} from '../api/services/evacuation-qr-service';
import { clearRetainedEvacuation } from '../api/services/mqtt-service';
import {
  AlarmGuardReason,
  mapOutcomeToGuardReason,
  ReceiveAlarmOutcome,
  useAlarmStore,
} from '../store/use-alarm-store';

export interface DevAlarmActionResult {
  outcome: ReceiveAlarmOutcome;
  reason: AlarmGuardReason;
  alarmId: string;
  sequence?: number;
  issuedAt: number;
}

export interface DevClearResult {
  clearedLocal: boolean;
  clearedRetained: boolean;
}

let devMenuRegistered = false;

export function fireDevEvacuationAlarm(
  now: number = Date.now(),
): DevAlarmActionResult {
  const { lastProcessedSequence, receiveAlarm } = useAlarmStore.getState();
  const sequence = (lastProcessedSequence ?? 0) + 1;
  const alarmId = `DEV-ALARM-${sequence}-${now.toString().slice(-4)}`;
  const outcome = receiveAlarm(
    {
      alarmId,
      message: `Simulated practice evacuation #${sequence} on Site 1.`,
      sequence,
      issuedAt: now,
      status: 'ACTIVE',
    },
    now,
  );

  return {
    outcome,
    reason: mapOutcomeToGuardReason(outcome),
    alarmId,
    sequence,
    issuedAt: now,
  };
}

export function fireDevDuplicateAlarm(
  now: number = Date.now(),
): DevAlarmActionResult {
  let state = useAlarmStore.getState();
  let targetAlarmId =
    state.activeAlarm?.alarmId ??
    state.seenAlarmIds[state.seenAlarmIds.length - 1];

  if (!targetAlarmId) {
    const seeded = fireDevEvacuationAlarm(now);
    targetAlarmId = seeded.alarmId;
    state = useAlarmStore.getState();
  }

  const outcome = state.receiveAlarm(
    {
      alarmId: targetAlarmId,
      message: 'Duplicate evacuation alarm (should be ignored).',
      sequence: (state.lastProcessedSequence ?? 1) + 1,
      issuedAt: now + 1,
      status: 'ACTIVE',
    },
    now + 1,
  );

  return {
    outcome,
    reason: mapOutcomeToGuardReason(outcome),
    alarmId: targetAlarmId,
    issuedAt: now + 1,
  };
}

export function fireDevStaleAlarm(
  now: number = Date.now(),
): DevAlarmActionResult {
  let state = useAlarmStore.getState();
  const hasWatermark =
    state.lastProcessedSequence !== null ||
    state.lastProcessedIssuedAt !== null ||
    state.lastClearedAt !== null;

  // Ensure a watermark exists if tested before any live/dev alarm has arrived.
  if (!hasWatermark) {
    state.clearEvacuation(now);
    state = useAlarmStore.getState();
  }

  const staleSequence =
    state.lastProcessedSequence !== null
      ? Math.max(0, state.lastProcessedSequence - 1)
      : undefined;
  const referenceTimestamp =
    state.lastProcessedIssuedAt ?? state.lastClearedAt ?? now;
  const staleIssuedAt = referenceTimestamp - 60_000;
  const alarmId = `DEV-STALE-${now.toString().slice(-4)}`;

  const outcome = state.receiveAlarm(
    {
      alarmId,
      message: 'Stale out-of-order alarm (should be rejected).',
      ...(staleSequence !== undefined ? { sequence: staleSequence } : {}),
      issuedAt: staleIssuedAt,
      status: 'ACTIVE',
    },
    now,
  );

  return {
    outcome,
    reason: mapOutcomeToGuardReason(outcome),
    alarmId,
    sequence: staleSequence,
    issuedAt: staleIssuedAt,
  };
}

export async function clearDevEvacuationState(): Promise<DevClearResult> {
  stopAlarmSound();
  useAlarmStore.getState().resetAlarms();

  let clearedRetained = false;
  try {
    await clearRetainedEvacuation();
    clearedRetained = true;
  } catch {
    // Offline or disconnected from broker; local evacuation state is still cleared.
    clearedRetained = false;
  }

  return { clearedLocal: true, clearedRetained };
}

/**
 * Read-only dev audit helper returning recent evacuation history summaries and
 * their per-evacuation QR token counts (ACTIVE / CONSUMED / REVOKED / EXPIRED).
 */
export async function getDevEvacuationTokenAudit(
  limit: number = 10,
): Promise<EvacuationAuditSummary[]> {
  return listEvacuationAuditSummaries(limit);
}

export interface DevMenuTarget {
  addMenuItem?: (title: string, handler: () => void) => void;
}

/**
 * Registers evacuation simulation actions in React Native's native Developer
 * Menu (guarded behind `__DEV__`). Safe to call repeatedly.
 */
export function registerEvacuationDevMenu(
  devMenuOverride?: DevMenuTarget,
): boolean {
  if (!__DEV__ || devMenuRegistered) {
    return false;
  }

  // Avoid triggering React Native's NativeEventEmitter warning inside Jest
  // unless a test explicitly supplies a devMenuOverride.
  if (!devMenuOverride && process.env.JEST_WORKER_ID !== undefined) {
    return false;
  }

  const target: DevMenuTarget | undefined = devMenuOverride ?? DevSettings;
  if (typeof target?.addMenuItem !== 'function') {
    return false;
  }

  devMenuRegistered = true;

  target.addMenuItem('GatePass: Fire Test Evacuation Alarm', () => {
    fireDevEvacuationAlarm();
  });
  target.addMenuItem('GatePass: Fire Duplicate Evacuation Alarm', () => {
    fireDevDuplicateAlarm();
  });
  target.addMenuItem('GatePass: Fire Stale / Out-of-Order Alarm', () => {
    fireDevStaleAlarm();
  });
  target.addMenuItem('GatePass: Clear / Reset Evacuation State', () => {
    clearDevEvacuationState().catch(() => undefined);
  });

  return true;
}

export function resetDevMenuRegistrationForTests(): void {
  devMenuRegistered = false;
}
