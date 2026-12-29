import { useAlarmStore } from '../../store/use-alarm-store';
import { EvacuationEndPayload } from '../../types/evacuation';
import { APP_CONFIG } from '../../constants/config';
import { stopAlarmSound } from './alarm-sound';
import { publishEvacuationEnd } from './mqtt-service';

/** Sends a waiting all-clear. It stays saved if the broker is offline. */
export async function flushPendingEvacuationEnd(): Promise<void> {
  const pending = useAlarmStore.getState().pendingEvacuationEnd;
  if (!pending) {
    return;
  }
  try {
    await publishEvacuationEnd(pending);
  } catch {
    return;
  }
  if (useAlarmStore.getState().pendingEvacuationEnd === pending) {
    useAlarmStore.setState({ pendingEvacuationEnd: null });
  }
}

/**
 * Ends the evacuation here at once, then tells every other phone. Does not
 * wait for the broker, so a bad connection never keeps the manager locked in.
 */
export function endSiteEvacuation(now: number = Date.now()): void {
  const {
    activeAlarm,
    clearEvacuation,
    lastProcessedIssuedAt,
    lastProcessedSequence,
  } = useAlarmStore.getState();
  // Never earlier than the alarm it ends, even if this phone's clock is behind.
  const issuedAt = Math.max(now, lastProcessedIssuedAt ?? 0);

  stopAlarmSound();
  clearEvacuation(issuedAt);
  if (!activeAlarm) {
    // The alarm was never sent, so no other phone is showing it.
    return;
  }

  const pendingEvacuationEnd: EvacuationEndPayload = {
    alarmId: activeAlarm.alarmId,
    siteId: APP_CONFIG.CURRENT_SITE_ID,
    issuedAt,
    ...(lastProcessedSequence !== null
      ? { sequence: lastProcessedSequence }
      : {}),
    status: 'CLEARED',
    scope: 'SITE',
  };
  useAlarmStore.setState({ pendingEvacuationEnd });
  flushPendingEvacuationEnd().catch(() => undefined);
}
