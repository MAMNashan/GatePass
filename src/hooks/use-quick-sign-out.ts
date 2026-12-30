import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  executeVisitorSignOut,
  resolveQuickSignOutManual,
  resolveQuickSignOutScan,
  syncPendingVisitorSignOuts,
} from '../api/services/visitor-sign-out-service';
import { VISITOR_CONFIG } from '../constants/visitor-config';
import { createVisitorBadgeQr } from '../services/visitor-service';
import { useVisitorStore } from '../store/use-visitor-store';
import {
  QuickSignOutLookupErrorCode,
  SignOutActionResult,
  VisitorVisit,
} from '../types/visitor';
import { useNetworkStatus } from './use-network-status';

export type QuickSignOutStage = 'lookup' | 'confirm' | 'closed';
export type QuickSignOutPhoneMode = 'scan' | 'manual';

export interface QuickSignOutError {
  code: QuickSignOutLookupErrorCode;
  message: string;
}

export interface QuickSignOutDemoTrigger {
  id: string;
  label: string;
  accessibilityLabel: string;
  payload: string;
}

export interface UseQuickSignOutResult {
  stage: QuickSignOutStage;
  phoneMode: QuickSignOutPhoneMode;
  setPhoneMode: (mode: QuickSignOutPhoneMode) => void;
  query: string;
  updateQuery: (value: string) => void;
  lookupError: QuickSignOutError | null;
  selectedVisit: VisitorVisit | null;
  closedResult: SignOutActionResult | null;
  secondsUntilReset: number;
  isOnline: boolean;
  pendingSyncCount: number;
  activeVisits: readonly VisitorVisit[];
  demoQrTriggers: readonly QuickSignOutDemoTrigger[];
  handleScanQr: (rawQr: string) => void;
  handleSubmitManual: () => void;
  selectVisit: (visit: VisitorVisit) => void;
  retryLookup: () => void;
  switchToManualFallback: () => void;
  confirmSignOut: () => void;
  returnToKioskHome: () => void;
  goBackToLookup: () => void;
}

/**
 * Decoupled state and business-logic hook for Quick Sign-Out by QR scan
 * and unified VIS- / BK- manual fallback, including offline queue handling
 * and automatic 5-second kiosk reset after departure confirmation.
 */
export function useQuickSignOut(onExit: () => void): UseQuickSignOutResult {
  const { isOnline } = useNetworkStatus();
  const visits = useVisitorStore(state => state.visits);
  const pendingSignOuts = useVisitorStore(state => state.pendingSignOuts);
  const searchActiveVisits = useVisitorStore(state => state.searchActiveVisits);

  const [stage, setStage] = useState<QuickSignOutStage>('lookup');
  const [phoneMode, setPhoneMode] = useState<QuickSignOutPhoneMode>('scan');
  const [query, setQuery] = useState('');
  const [lookupError, setLookupError] = useState<QuickSignOutError | null>(
    null,
  );
  const [selectedVisit, setSelectedVisit] = useState<VisitorVisit | null>(null);
  const [closedResult, setClosedResult] = useState<SignOutActionResult | null>(
    null,
  );
  const [secondsUntilReset, setSecondsUntilReset] = useState<number>(
    VISITOR_CONFIG.WELCOME_COUNTDOWN_SECONDS,
  );

  const hasExitedRef = useRef(false);
  const onExitRef = useRef(onExit);
  onExitRef.current = onExit;

  // Flush locally queued offline sign-outs automatically when back online.
  useEffect(() => {
    if (isOnline && pendingSignOuts.length > 0) {
      syncPendingVisitorSignOuts();
    }
  }, [isOnline, pendingSignOuts.length]);

  const returnToKioskHome = useCallback(() => {
    if (hasExitedRef.current) {
      return;
    }
    hasExitedRef.current = true;
    onExitRef.current();
  }, []);

  // 5-second auto-reset countdown on the "Visit Closed / Thank You" screen.
  useEffect(() => {
    if (stage !== 'closed') {
      return undefined;
    }

    setSecondsUntilReset(VISITOR_CONFIG.WELCOME_COUNTDOWN_SECONDS);
    const interval = setInterval(() => {
      setSecondsUntilReset(prev => {
        if (prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1_000);

    return () => clearInterval(interval);
  }, [stage]);

  useEffect(() => {
    if (stage === 'closed' && secondsUntilReset === 0) {
      returnToKioskHome();
    }
  }, [stage, secondsUntilReset, returnToKioskHome]);

  const allActiveVisits = useMemo(
    () => visits.filter(item => item.status === 'CHECKED_IN'),
    [visits],
  );

  const activeVisits = useMemo(
    () => searchActiveVisits(query),
    // Recompute whenever visits in the store change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [query, visits, searchActiveVisits],
  );

  const demoQrTriggers = useMemo<QuickSignOutDemoTrigger[]>(
    () =>
      allActiveVisits.slice(0, 3).map(item => ({
        id: item.passId,
        label: item.bookingCode
          ? `${item.passId} · ${item.bookingCode}`
          : `${item.passId} · ${item.fullName}`,
        accessibilityLabel: `Scan active QR ${item.passId}`,
        payload: createVisitorBadgeQr(item),
      })),
    [allActiveVisits],
  );

  const updateQuery = useCallback((value: string) => {
    setQuery(value);
    setLookupError(null);
  }, []);

  const selectVisit = useCallback((visit: VisitorVisit) => {
    setLookupError(null);
    setSelectedVisit(visit);
    setStage('confirm');
  }, []);

  const handleScanQr = useCallback(
    (rawQr: string) => {
      const result = resolveQuickSignOutScan(rawQr);
      if (result.status === 'found') {
        selectVisit(result.visit);
        return;
      }
      setSelectedVisit(null);
      setStage('lookup');
      setLookupError({ code: result.code, message: result.message });
    },
    [selectVisit],
  );

  const handleSubmitManual = useCallback(() => {
    const result = resolveQuickSignOutManual(query);
    if (result.status === 'found') {
      selectVisit(result.visit);
      return;
    }
    setSelectedVisit(null);
    setStage('lookup');
    setLookupError({ code: result.code, message: result.message });
  }, [query, selectVisit]);

  const retryLookup = useCallback(() => {
    setLookupError(null);
    setSelectedVisit(null);
    setQuery('');
    setStage('lookup');
  }, []);

  const switchToManualFallback = useCallback(() => {
    setLookupError(null);
    setPhoneMode('manual');
    setStage('lookup');
  }, []);

  const goBackToLookup = useCallback(() => {
    setSelectedVisit(null);
    setLookupError(null);
    setStage('lookup');
  }, []);

  const confirmSignOut = useCallback(() => {
    if (!selectedVisit) {
      return;
    }
    const result = executeVisitorSignOut(selectedVisit, { isOnline });
    setClosedResult(result);
    setSelectedVisit(result.visit);
    setStage('closed');
  }, [selectedVisit, isOnline]);

  return {
    stage,
    phoneMode,
    setPhoneMode,
    query,
    updateQuery,
    lookupError,
    selectedVisit,
    closedResult,
    secondsUntilReset,
    isOnline,
    pendingSyncCount: pendingSignOuts.length,
    activeVisits,
    demoQrTriggers,
    handleScanQr,
    handleSubmitManual,
    selectVisit,
    retryLookup,
    switchToManualFallback,
    confirmSignOut,
    returnToKioskHome,
    goBackToLookup,
  };
}
