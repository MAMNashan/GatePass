import { useCallback, useEffect, useMemo, useState } from 'react';
import { recordAccessQrTokenMetadata } from '../api/services/evacuation-qr-service';
import { COLORS } from '../constants/theme';
import { APP_CONFIG } from '../constants/config';
import { useAuthStore } from '../store/use-auth-store';
import { useGateStore } from '../store/use-gate-store';
import { QrPassPayload } from '../types/gatepass';
import { getRemainingSeconds } from '../utils/date-formatter';
import { getInitials } from '../utils/get-initials';
import { createQrPassPayload } from '../utils/qr-validator';

const VALIDITY_SECONDS = Math.ceil(APP_CONFIG.QR_VALIDITY_MS / 1000);

export function useWorkerPass() {
  const currentWorker = useGateStore(state => state.currentWorker);
  const authEmail = useAuthStore(state => state.user?.email);
  const attendanceStatus = useGateStore(
    state =>
      state.attendanceByWorker[state.currentWorker.workerId] ?? 'CHECKED_OUT',
  );
  const [payload, setPayload] = useState<QrPassPayload>(() =>
    createQrPassPayload(currentWorker.workerId, currentWorker.siteId),
  );
  const [secondsLeft, setSecondsLeft] = useState<number>(VALIDITY_SECONDS);
  const [isQrExpanded, setIsQrExpanded] = useState(false);
  const openQr = useCallback(() => setIsQrExpanded(true), []);
  const closeQr = useCallback(() => setIsQrExpanded(false), []);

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
    recordAccessQrTokenMetadata(fresh, {
      name: currentWorker.name.replace(/\s*\(Sample\)/u, ''),
      email: authEmail,
    }).catch(() => undefined);
  }, [
    authEmail,
    currentWorker.name,
    currentWorker.siteId,
    currentWorker.workerId,
  ]);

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
  const initials = getInitials(currentWorker.name);
  const isCheckedIn = attendanceStatus === 'CHECKED_IN';
  // Sample data is flagged in the tip card, so keep the name itself clean.
  const displayName = currentWorker.name.replace(/\s*\(Sample\)/u, '');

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
    displayName,
    regeneratePass,
    isQrExpanded,
    openQr,
    closeQr,
  };
}
