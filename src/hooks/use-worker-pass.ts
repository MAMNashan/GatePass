import { useCallback, useEffect, useMemo, useState } from 'react';
import { COLORS } from '../constants/theme';
import { APP_CONFIG } from '../constants/config';
import { useAlarmStore } from '../store/use-alarm-store';
import { useAuthStore } from '../store/use-auth-store';
import { useGateStore } from '../store/use-gate-store';
import { MqttConnectionStatus, QrPassPayload } from '../types/gatepass';
import { getRemainingSeconds } from '../utils/date-formatter';
import { createQrPassPayload } from '../utils/qr-validator';

const VALIDITY_SECONDS = Math.ceil(APP_CONFIG.QR_VALIDITY_MS / 1000);

function getSafetyBadge(status: MqttConnectionStatus) {
  if (status === 'connected') {
    return { label: 'Alerts live', tone: 'success' as const };
  }
  if (status === 'connecting' || status === 'reconnecting') {
    return { label: 'Connecting', tone: 'warning' as const };
  }
  return { label: 'Alerts offline', tone: 'neutral' as const };
}

export function useWorkerPass() {
  const currentWorker = useGateStore(state => state.currentWorker);
  const attendanceStatus = useGateStore(
    state =>
      state.attendanceByWorker[state.currentWorker.workerId] ?? 'CHECKED_OUT',
  );
  const mqttStatus = useAlarmStore(state => state.mqttStatus);
  const logout = useAuthStore(state => state.clearSession);
  const [payload, setPayload] = useState<QrPassPayload>(() =>
    createQrPassPayload(currentWorker.workerId, currentWorker.siteId),
  );
  const [secondsLeft, setSecondsLeft] = useState<number>(VALIDITY_SECONDS);

  const regeneratePass = useCallback(() => {
    const now = Date.now();
    const fresh = createQrPassPayload(
      currentWorker.workerId,
      currentWorker.siteId,
      now,
      APP_CONFIG.QR_VALIDITY_MS,
    );
    setPayload(fresh);
    setSecondsLeft(getRemainingSeconds(fresh.expiresAt, now));
  }, [currentWorker.siteId, currentWorker.workerId]);

  useEffect(() => {
    regeneratePass();
  }, [regeneratePass]);

  useEffect(() => {
    const interval = setInterval(() => {
      const now = Date.now();
      if (now >= payload.expiresAt) {
        regeneratePass();
      } else {
        setSecondsLeft(getRemainingSeconds(payload.expiresAt, now));
      }
    }, APP_CONFIG.QR_REFRESH_TICK_MS);

    return () => clearInterval(interval);
  }, [payload.expiresAt, regeneratePass]);

  const serializedQr = useMemo(() => JSON.stringify(payload), [payload]);
  const progress = Math.max(0, Math.min(1, secondsLeft / VALIDITY_SECONDS));
  const isExpiringSoon = secondsLeft <= 7;
  const ringColor = isExpiringSoon ? COLORS.warning : COLORS.primary;
  const initials = currentWorker.name
    .replace('(Sample)', '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() ?? '')
    .join('');
  const isCheckedIn = attendanceStatus === 'CHECKED_IN';
  const safety = getSafetyBadge(mqttStatus);

  return {
    currentWorker,
    payload,
    secondsLeft,
    serializedQr,
    progress,
    isExpiringSoon,
    ringColor,
    initials,
    isCheckedIn,
    safety,
    regeneratePass,
    logout,
  };
}
