import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildSiteLeadCandidates,
  executeSiteLeadTransition,
  resolveSiteLeadWorkerScan,
  retrySiteLeadQueue,
  searchSiteLeadWorkers,
  SITE_LEAD_DEFAULT_GATE_ID,
} from '../api/services/site-lead-attendance-service';
import { QrDemoTrigger } from '../components/visitor-qr-scanner-card';
import { APP_CONFIG } from '../constants/config';
import { useGateStore } from '../store/use-gate-store';
import { useSiteLeadStore } from '../store/use-site-lead-store';
import { AttendanceAction } from '../types/gatepass';
import {
  SiteLeadConflictState,
  SiteLeadQueuedAction,
  SiteLeadSyncStatus,
  SiteLeadWorkerCandidate,
} from '../types/site-lead';
import { createQrPassPayload } from '../utils/qr-validator';
import {
  KioskCameraPermissionResult,
  useKioskCameraPermission,
} from './use-kiosk-camera-permission';
import { useNetworkStatus } from './use-network-status';
import { useNow } from './use-now';
import { useSiteAttendance } from './use-site-attendance';

const ATTENDANCE_REFRESH_MS = 15_000;

export interface SiteLeadActionFeedback {
  tone: 'success' | 'warning' | 'error';
  message: string;
  timestamp: number;
  gateId: string;
  syncStatus?: SiteLeadSyncStatus;
}

export interface SiteLeadCheckInController {
  gateId: string;
  isOnline: boolean;
  cameraPermission: KioskCameraPermissionResult;
  query: string;
  setQuery: (value: string) => void;
  clearQuery: () => void;
  candidates: SiteLeadWorkerCandidate[];
  filteredCandidates: SiteLeadWorkerCandidate[];
  selectedWorker: SiteLeadWorkerCandidate | null;
  selectWorker: (worker: SiteLeadWorkerCandidate) => void;
  clearSelection: () => void;
  scanError: string | null;
  clearScanError: () => void;
  handleScanWorker: (rawInput: string) => void;
  conflict: SiteLeadConflictState | null;
  dismissConflict: () => void;
  confirmConflictOverride: () => Promise<void>;
  feedback: SiteLeadActionFeedback | null;
  clearFeedback: () => void;
  isSubmitting: boolean;
  submitAction: (action: AttendanceAction) => Promise<void>;
  queuedActions: SiteLeadQueuedAction[];
  lastSyncError: string | null;
  isRetryingSync: boolean;
  retryQueue: () => Promise<void>;
  demoTriggers: QrDemoTrigger[];
}

/**
 * Decoupled state and orchestration hook for Site Lead Mode (W3-04):
 * handles worker QR/badge scanning, roster search, explicit Check-In / Check-Out
 * actions, conflict confirmation overrides, and offline queue retries.
 */
export function useSiteLeadCheckIn(
  gateId: string = SITE_LEAD_DEFAULT_GATE_ID,
): SiteLeadCheckInController {
  const { isOnline } = useNetworkStatus();
  const cameraPermission = useKioskCameraPermission();

  const activityLog = useGateStore(state => state.activityLog);
  const attendanceByWorker = useGateStore(state => state.attendanceByWorker);
  const queuedActions = useSiteLeadStore(state => state.queuedActions);
  const lastSyncError = useSiteLeadStore(state => state.lastSyncError);

  const now = Math.max(
    useNow(ATTENDANCE_REFRESH_MS),
    activityLog[0]?.timestamp ?? 0,
  );
  const { knownWorkers } = useSiteAttendance(true, now);

  const candidates = useMemo(
    () => buildSiteLeadCandidates(knownWorkers, attendanceByWorker),
    [attendanceByWorker, knownWorkers],
  );

  const [query, setQueryState] = useState('');
  const [selectedWorkerId, setSelectedWorkerId] = useState<string | null>(null);
  const [syntheticWorker, setSyntheticWorker] =
    useState<SiteLeadWorkerCandidate | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<SiteLeadConflictState | null>(null);
  const [feedback, setFeedback] = useState<SiteLeadActionFeedback | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRetryingSync, setIsRetryingSync] = useState(false);

  const filteredCandidates = useMemo(
    () => searchSiteLeadWorkers(candidates, query),
    [candidates, query],
  );

  const selectedWorker = useMemo(() => {
    if (!selectedWorkerId) {
      return null;
    }
    const rosterMatch = candidates.find(
      candidate => candidate.workerId === selectedWorkerId,
    );
    if (rosterMatch) {
      return rosterMatch;
    }
    return syntheticWorker?.workerId === selectedWorkerId
      ? syntheticWorker
      : null;
  }, [candidates, selectedWorkerId, syntheticWorker]);

  const wasOnlineRef = useRef(isOnline);
  useEffect(() => {
    const reconnected = !wasOnlineRef.current && isOnline;
    wasOnlineRef.current = isOnline;
    if (reconnected && queuedActions.length > 0) {
      retrySiteLeadQueue(true).catch(() => undefined);
    }
  }, [isOnline, queuedActions.length]);

  const setQuery = useCallback((value: string) => {
    setQueryState(value);
    setScanError(null);
  }, []);

  const clearQuery = useCallback(() => {
    setQueryState('');
  }, []);

  const selectWorker = useCallback((worker: SiteLeadWorkerCandidate) => {
    setSelectedWorkerId(worker.workerId);
    setSyntheticWorker(worker);
    setScanError(null);
    setConflict(null);
    setFeedback(null);
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedWorkerId(null);
    setSyntheticWorker(null);
    setConflict(null);
    setFeedback(null);
  }, []);

  const clearScanError = useCallback(() => {
    setScanError(null);
  }, []);

  const clearFeedback = useCallback(() => {
    setFeedback(null);
  }, []);

  const dismissConflict = useCallback(() => {
    setConflict(null);
  }, []);

  const handleScanWorker = useCallback(
    (rawInput: string) => {
      const result = resolveSiteLeadWorkerScan(
        rawInput,
        candidates,
        APP_CONFIG.CURRENT_SITE_ID,
      );
      if (result.status === 'error') {
        setScanError(result.message);
        setConflict(null);
        return;
      }

      setScanError(null);
      setConflict(null);
      setFeedback(null);
      setSelectedWorkerId(result.worker.workerId);
      setSyntheticWorker(result.worker);
    },
    [candidates],
  );

  const runTransition = useCallback(
    async (
      worker: SiteLeadWorkerCandidate,
      action: AttendanceAction,
      allowOverride: boolean,
    ): Promise<void> => {
      if (isSubmitting) {
        return;
      }
      setIsSubmitting(true);
      try {
        const result = await executeSiteLeadTransition({
          worker,
          action,
          gateId,
          isOnline,
          allowOverride,
        });

        if (result.status === 'conflict') {
          setConflict(result.conflict);
          setFeedback(null);
          return;
        }

        if (result.status === 'error') {
          setConflict(null);
          setFeedback({
            tone: 'error',
            message: result.message,
            timestamp: Date.now(),
            gateId,
          });
          return;
        }

        setConflict(null);
        setFeedback({
          tone: result.syncStatus === 'SYNCED' ? 'success' : 'warning',
          message: result.message,
          timestamp: result.entry.timestamp,
          gateId: result.gateId,
          syncStatus: result.syncStatus,
        });
      } finally {
        setIsSubmitting(false);
      }
    },
    [gateId, isOnline, isSubmitting],
  );

  const submitAction = useCallback(
    async (action: AttendanceAction): Promise<void> => {
      if (!selectedWorker) {
        return;
      }
      await runTransition(selectedWorker, action, false);
    },
    [runTransition, selectedWorker],
  );

  const confirmConflictOverride = useCallback(async (): Promise<void> => {
    if (!conflict) {
      return;
    }
    const targetWorker = selectedWorker ?? conflict.worker;
    await runTransition(targetWorker, conflict.requestedAction, true);
  }, [conflict, runTransition, selectedWorker]);

  const retryQueue = useCallback(async (): Promise<void> => {
    if (isRetryingSync) {
      return;
    }
    setIsRetryingSync(true);
    try {
      const result = await retrySiteLeadQueue(isOnline);
      if (result.syncedCount > 0 && result.remainingCount === 0) {
        setFeedback({
          tone: 'success',
          message: `Synced ${result.syncedCount} queued gate ${
            result.syncedCount === 1 ? 'action' : 'actions'
          }.`,
          timestamp: Date.now(),
          gateId,
          syncStatus: 'SYNCED',
        });
      } else if (result.error) {
        setFeedback({
          tone: 'warning',
          message: result.error,
          timestamp: Date.now(),
          gateId,
          syncStatus: 'QUEUED_OFFLINE',
        });
      }
    } finally {
      setIsRetryingSync(false);
    }
  }, [gateId, isOnline, isRetryingSync]);

  const demoTriggers = useMemo<QrDemoTrigger[]>(() => {
    const localWorkers = candidates.filter(
      worker => worker.siteId === APP_CONFIG.CURRENT_SITE_ID,
    );
    const triggers: QrDemoTrigger[] = [];

    if (localWorkers[0]) {
      const first = localWorkers[0];
      triggers.push({
        id: `qr-${first.workerId}`,
        label: `${first.workerId} · QR`,
        accessibilityLabel: `Scan demo QR for ${first.name}`,
        payload: JSON.stringify(
          createQrPassPayload(first.workerId, APP_CONFIG.CURRENT_SITE_ID),
        ),
      });
    }

    if (localWorkers[1]) {
      const second = localWorkers[1];
      triggers.push({
        id: `badge-${second.workerId}`,
        label: second.badgeId,
        accessibilityLabel: `Scan demo badge for ${second.name}`,
        payload: second.badgeId,
      });
    }

    if (__DEV__) {
      triggers.push({
        id: 'invalid-scan',
        label: 'Invalid QR',
        accessibilityLabel: 'Simulate invalid worker scan',
        payload: '{not-valid-json',
      });
    }

    return triggers;
  }, [candidates]);

  return {
    gateId,
    isOnline,
    cameraPermission,
    query,
    setQuery,
    clearQuery,
    candidates,
    filteredCandidates,
    selectedWorker,
    selectWorker,
    clearSelection,
    scanError,
    clearScanError,
    handleScanWorker,
    conflict,
    dismissConflict,
    confirmConflictOverride,
    feedback,
    clearFeedback,
    isSubmitting,
    submitAction,
    queuedActions,
    lastSyncError,
    isRetryingSync,
    retryQueue,
    demoTriggers,
  };
}
