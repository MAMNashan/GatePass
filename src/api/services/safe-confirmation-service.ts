import { useAlarmStore } from '../../store/use-alarm-store';
import { MarkSafeMethod } from '../../types/evacuation';
import { RawMarkSafePayload, SafeConfirmation } from '../../types/gatepass';
import {
  isAttendanceWorkerId,
  publishMarkSafe,
  publishSafeConfirmation,
  subscribeToSafeConfirmation,
} from './mqtt-service';

const MAX_PENDING_CONFIRMATIONS = 200;

interface ManagerMarking extends SafeConfirmation {
  method?: MarkSafeMethod;
}

interface PendingConfirmation {
  confirmation: ManagerMarking;
  publish: (confirmation: ManagerMarking) => Promise<unknown>;
}

/** Messages not yet accepted by the broker. In memory only. */
let pendingConfirmations: PendingConfirmation[] = [];

/** Same topic as a worker's own report, which every manager phone follows. */
function publishToManagers({
  alarmId,
  workerId,
  time,
  method,
}: ManagerMarking) {
  return publishMarkSafe(workerId, time, { alarmId, method });
}

/** Sends waiting confirmations. They stay queued if the broker is offline. */
export async function flushPendingSafeConfirmations(): Promise<void> {
  const batch = pendingConfirmations;
  pendingConfirmations = [];
  await Promise.all(
    batch.map(pending =>
      pending.publish(pending.confirmation).catch(() => {
        pendingConfirmations = [...pendingConfirmations, pending].slice(
          -MAX_PENDING_CONFIRMATIONS,
        );
      }),
    ),
  );
}

/** Tells the worker's phone and the other managers that a worker is safe. */
export function shareSafeConfirmation(
  confirmation: ManagerMarking,
): Promise<void> {
  if (!isAttendanceWorkerId(confirmation.workerId)) {
    return Promise.resolve();
  }
  pendingConfirmations = [
    ...pendingConfirmations,
    { confirmation, publish: publishSafeConfirmation },
    { confirmation, publish: publishToManagers },
  ].slice(-MAX_PENDING_CONFIRMATIONS);
  return flushPendingSafeConfirmations();
}

/**
 * Returns null unless the message confirms `workerId` for a named alarm. It
 * silences an evacuation alarm, so nothing is assumed when a field is missing.
 */
export function parseSafeConfirmation(
  { alarmId, workerId, time }: RawMarkSafePayload,
  expectedWorkerId: string,
): SafeConfirmation | null {
  if (
    typeof alarmId !== 'string' ||
    !alarmId.trim() ||
    workerId !== expectedWorkerId ||
    typeof time !== 'number' ||
    !Number.isFinite(time) ||
    time <= 0
  ) {
    return null;
  }
  return { alarmId: alarmId.trim(), workerId: expectedWorkerId, time };
}

/** Marks this worker safe when a manager's phone says so. */
export function listenForSafeConfirmation(workerId: string): () => void {
  return subscribeToSafeConfirmation(workerId, payload => {
    const confirmation = parseSafeConfirmation(payload, workerId);
    if (confirmation) {
      useAlarmStore.getState().receiveSafeConfirmation(confirmation);
    }
  });
}

export function resetSafeConfirmationsForTests(): void {
  pendingConfirmations = [];
}
