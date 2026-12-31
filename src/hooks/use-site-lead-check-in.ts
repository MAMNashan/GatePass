import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildSiteLeadCandidates,
  deduplicateSiteLeadWorkers,
  executeSiteLeadTransition,
  mergeSiteLeadWorkerDirectory,
  querySiteLeadWorkers,
  resolveSiteLeadWorkerScan,
  retrySiteLeadQueue,
  SITE_LEAD_DEFAULT_GATE_ID,
  SITE_LEAD_DEFAULT_PAGE_SIZE,
  SITE_LEAD_SEARCH_DEBOUNCE_MS,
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
  SiteLeadWorkerSearchAdapter,
} from '../types/site-lead';
import { createQrPassPayload } from '../utils/qr-validator';
import { useDebouncedValue } from './use-debounced-value';
import {
  KioskCameraPermissionResult,
  useKioskCameraPermission,
} from './use-kiosk-camera-permission';
import { useNetworkStatus } from './use-network-status';
import { useNow } from './use-now';
import { useSiteAttendance } from './use-site-attendance';

const ATTENDANCE_REFRESH_MS = 15_000;
const MIN_SEARCH_PREVIEW_CHARS = 2;
const MAX_SEARCH_PREVIEW_ITEMS = 5;

export interface UseSiteLeadCheckInOptions {
  gateId?: string;
  pageSize?: number;
  searchDebounceMs?: number;
  /** Includes the deterministic 1,000+ mock worker directory (default true). */
  includeMockDirectory?: boolean;
  /** Optional W3-05 remote debounced search & pagination adapter. */
  searchAdapter?: SiteLeadWorkerSearchAdapter;
}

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
  manualId: string;
  setManualId: (value: string) => void;
  submitManualLookup: () => void;
  query: string;
  debouncedQuery: string;
  setQuery: (value: string) => void;
  clearQuery: () => void;
  page: number;
  pageSize: number;
  candidates: SiteLeadWorkerCandidate[];
  filteredCandidates: SiteLeadWorkerCandidate[];
  quickSearchMatches: SiteLeadWorkerCandidate[];
  isShortSearchQuery: boolean;
  totalMatches: number;
  hasMore: boolean;
  isSearching: boolean;
  searchError: string | null;
  loadMore: () => void;
  retrySearch: () => void;
  selectedWorker: SiteLeadWorkerCandidate | null;
  selectedWorkerSyncStatus: SiteLeadSyncStatus;
  lastScanNotice: string | null;
  clearScanNotice: () => void;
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
  submittingAction: AttendanceAction | null;
  submitAction: (action: AttendanceAction) => Promise<void>;
  queuedActions: SiteLeadQueuedAction[];
  lastSyncError: string | null;
  isRetryingSync: boolean;
  retryQueue: () => Promise<void>;
  demoTriggers: QrDemoTrigger[];
}

/**
 * Decoupled state and orchestration hook for Site Lead Mode (W3-04 / W3-05):
 * handles worker QR/badge scanning, manual ID fallback, 1,000+ worker
 * debounced search & deduplicated pagination, explicit Check-In / Check-Out
 * with double-tap protection, conflict overrides, and offline queue retries.
 */
export function useSiteLeadCheckIn(
  options: UseSiteLeadCheckInOptions = {},
): SiteLeadCheckInController {
  const {
    gateId = SITE_LEAD_DEFAULT_GATE_ID,
    pageSize = SITE_LEAD_DEFAULT_PAGE_SIZE,
    searchDebounceMs = SITE_LEAD_SEARCH_DEBOUNCE_MS,
    includeMockDirectory = true,
    searchAdapter,
  } = options;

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

  const rosterCandidates = useMemo(
    () => buildSiteLeadCandidates(knownWorkers, attendanceByWorker),
    [attendanceByWorker, knownWorkers],
  );

  const candidates = useMemo(
    () =>
      includeMockDirectory
        ? mergeSiteLeadWorkerDirectory(
            rosterCandidates,
            attendanceByWorker,
            activityLog,
          )
        : rosterCandidates,
    [activityLog, attendanceByWorker, includeMockDirectory, rosterCandidates],
  );

  const [manualId, setManualIdState] = useState('');
  const [query, setQueryState] = useState('');
  const [page, setPage] = useState(1);
  const [searchReloadNonce, setSearchReloadNonce] = useState(0);
  const [remoteItems, setRemoteItems] = useState<SiteLeadWorkerCandidate[]>([]);
  const [remoteTotal, setRemoteTotal] = useState(0);
  const [remoteHasMore, setRemoteHasMore] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [selectedWorkerId, setSelectedWorkerId] = useState<string | null>(null);
  const [syntheticWorker, setSyntheticWorker] =
    useState<SiteLeadWorkerCandidate | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [lastScanNotice, setLastScanNotice] = useState<string | null>(null);
  const [conflict, setConflict] = useState<SiteLeadConflictState | null>(null);
  const [feedback, setFeedback] = useState<SiteLeadActionFeedback | null>(null);
  const [submittingAction, setSubmittingAction] =
    useState<AttendanceAction | null>(null);
  const [isRetryingSync, setIsRetryingSync] = useState(false);

  // Synchronous ref guards prevent double-taps within the same render tick.
  const isSubmittingRef = useRef(false);
  const isRetryingRef = useRef(false);

  const debouncedQuery = useDebouncedValue(query, searchDebounceMs);
  const trimmedQuery = query.trim();
  const trimmedDebouncedQuery = debouncedQuery.trim();
  const isShortSearchQuery =
    trimmedQuery.length > 0 && trimmedQuery.length < MIN_SEARCH_PREVIEW_CHARS;
  const effectiveSearchQuery =
    trimmedDebouncedQuery.length >= MIN_SEARCH_PREVIEW_CHARS
      ? trimmedDebouncedQuery
      : '';

  const localSearchPage = useMemo(
    () =>
      querySiteLeadWorkers(candidates, {
        query: effectiveSearchQuery,
        page,
        pageSize,
      }),
    [candidates, effectiveSearchQuery, page, pageSize],
  );

  useEffect(() => {
    if (!searchAdapter) {
      setIsSearching(false);
      setSearchError(null);
      return undefined;
    }

    let cancelled = false;
    setIsSearching(true);
    setSearchError(null);

    Promise.resolve(
      searchAdapter({
        query: effectiveSearchQuery,
        page,
        pageSize,
        siteId: APP_CONFIG.CURRENT_SITE_ID,
      }),
    )
      .then(result => {
        if (cancelled) {
          return;
        }
        setRemoteItems(prev =>
          page <= 1
            ? deduplicateSiteLeadWorkers(result.items)
            : deduplicateSiteLeadWorkers([...prev, ...result.items]),
        );
        setRemoteTotal(result.total);
        setRemoteHasMore(result.hasMore);
      })
      .catch(error => {
        if (cancelled) {
          return;
        }
        setSearchError(
          error instanceof Error
            ? error.message
            : 'Unable to search workers right now.',
        );
      })
      .finally(() => {
        if (!cancelled) {
          setIsSearching(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [effectiveSearchQuery, page, pageSize, searchAdapter, searchReloadNonce]);

  const filteredCandidates = searchAdapter
    ? remoteItems
    : localSearchPage.items;
  const quickSearchMatches = useMemo(
    () =>
      trimmedDebouncedQuery.length >= MIN_SEARCH_PREVIEW_CHARS
        ? filteredCandidates.slice(0, MAX_SEARCH_PREVIEW_ITEMS)
        : [],
    [filteredCandidates, trimmedDebouncedQuery],
  );
  const totalMatches = searchAdapter ? remoteTotal : localSearchPage.total;
  const hasMore = searchAdapter ? remoteHasMore : localSearchPage.hasMore;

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

  const selectedWorkerSyncStatus: SiteLeadSyncStatus = useMemo(() => {
    if (!selectedWorker) {
      return 'SYNCED';
    }
    return queuedActions.some(
      item => item.entry.workerId === selectedWorker.workerId,
    )
      ? 'QUEUED_OFFLINE'
      : 'SYNCED';
  }, [queuedActions, selectedWorker]);

  const wasOnlineRef = useRef(isOnline);
  useEffect(() => {
    const reconnected = !wasOnlineRef.current && isOnline;
    wasOnlineRef.current = isOnline;
    if (reconnected && queuedActions.length > 0) {
      retrySiteLeadQueue(true).catch(() => undefined);
    }
  }, [isOnline, queuedActions.length]);

  const setManualId = useCallback((value: string) => {
    setManualIdState(value);
    setScanError(null);
  }, []);

  const setQuery = useCallback((value: string) => {
    setQueryState(value);
    setPage(1);
    setScanError(null);
  }, []);

  const clearQuery = useCallback(() => {
    setQueryState('');
    setPage(1);
    setSearchError(null);
  }, []);

  const loadMore = useCallback(() => {
    if (!hasMore || isSearching) {
      return;
    }
    setPage(prev => prev + 1);
  }, [hasMore, isSearching]);

  const retrySearch = useCallback(() => {
    setSearchError(null);
    setSearchReloadNonce(prev => prev + 1);
  }, []);

  const selectWorker = useCallback((worker: SiteLeadWorkerCandidate) => {
    setSelectedWorkerId(worker.workerId);
    setSyntheticWorker(worker);
    setScanError(null);
    setLastScanNotice(null);
    setConflict(null);
    setFeedback(null);
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedWorkerId(null);
    setSyntheticWorker(null);
    setLastScanNotice(null);
    setConflict(null);
    setFeedback(null);
  }, []);

  const clearScanError = useCallback(() => {
    setScanError(null);
  }, []);

  const clearScanNotice = useCallback(() => {
    setLastScanNotice(null);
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
        setLastScanNotice(null);
        setConflict(null);
        return;
      }

      setScanError(null);
      setLastScanNotice(
        result.matchedBy === 'qr'
          ? `QR matched · ${result.worker.name} (${result.worker.workerId})`
          : `ID matched · ${result.worker.name} (${result.worker.badgeId})`,
      );
      setConflict(null);
      setFeedback(null);
      setManualIdState('');
      setSelectedWorkerId(result.worker.workerId);
      setSyntheticWorker(result.worker);
    },
    [candidates],
  );

  const submitManualLookup = useCallback(() => {
    handleScanWorker(manualId);
  }, [handleScanWorker, manualId]);

  const runTransition = useCallback(
    async (
      worker: SiteLeadWorkerCandidate,
      action: AttendanceAction,
      allowOverride: boolean,
    ): Promise<void> => {
      if (isSubmittingRef.current) {
        return;
      }
      isSubmittingRef.current = true;
      setSubmittingAction(action);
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
        isSubmittingRef.current = false;
        setSubmittingAction(null);
      }
    },
    [gateId, isOnline],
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
    if (isRetryingRef.current) {
      return;
    }
    isRetryingRef.current = true;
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
      isRetryingRef.current = false;
      setIsRetryingSync(false);
    }
  }, [gateId, isOnline]);

  const demoTriggers = useMemo<QrDemoTrigger[]>(() => {
    const localWorkers = rosterCandidates.filter(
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
  }, [rosterCandidates]);

  return {
    gateId,
    isOnline,
    cameraPermission,
    manualId,
    setManualId,
    submitManualLookup,
    query,
    debouncedQuery,
    setQuery,
    clearQuery,
    page,
    pageSize,
    candidates,
    filteredCandidates,
    quickSearchMatches,
    isShortSearchQuery,
    totalMatches,
    hasMore,
    isSearching,
    searchError,
    loadMore,
    retrySearch,
    selectedWorker,
    selectedWorkerSyncStatus,
    lastScanNotice,
    clearScanNotice,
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
    isSubmitting: submittingAction !== null,
    submittingAction,
    submitAction,
    queuedActions,
    lastSyncError,
    isRetryingSync,
    retryQueue,
    demoTriggers,
  };
}
