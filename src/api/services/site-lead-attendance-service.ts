import { APP_CONFIG } from '../../constants/config';
import { findCachedProfileByWorkerId } from '../../db';
import { useGateStore } from '../../store/use-gate-store';
import { useSiteLeadStore } from '../../store/use-site-lead-store';
import {
  ActivityLogEntry,
  AttendanceAction,
  AttendanceStatus,
} from '../../types/gatepass';
import {
  SiteLeadAttendanceApiRequest,
  SiteLeadAttendanceApiResponse,
  SiteLeadAttendanceStatus,
  SiteLeadQueuedAction,
  SiteLeadScanErrorCode,
  SiteLeadScanResult,
  SiteLeadTransitionResult,
  SiteLeadWorkerCandidate,
  SiteLeadWorkerSearchPage,
  SiteLeadWorkerSearchParams,
} from '../../types/site-lead';
import { WorkerAttendanceSummary } from '../../utils/attendance-summary';
import { validateQrCode } from '../../utils/qr-validator';
import { mapApiError } from '../api-error';
import { apiClient } from '../mocks/mock-api';
import { getMockSiteLeadWorkers } from '../mocks/site-lead-workers-mock';
import { shareAttendanceEntry } from './attendance-sync-service';

export const SITE_LEAD_DEFAULT_GATE_ID = 'MAIN-GATE';
export const SITE_LEAD_DEFAULT_PAGE_SIZE = 25;
export const SITE_LEAD_SEARCH_DEBOUNCE_MS = 250;

const BADGE_PATTERN = /^[A-Za-z0-9_-]{2,40}$/;

export interface ExecuteSiteLeadTransitionParams {
  worker: SiteLeadWorkerCandidate;
  action: AttendanceAction;
  gateId?: string;
  isOnline: boolean;
  allowOverride?: boolean;
  now?: number;
}

export interface SiteLeadQueueRetryResult {
  syncedCount: number;
  remainingCount: number;
  error: string | null;
}

/** Formats a canonical badge identifier from a worker ID. */
export function formatWorkerBadgeId(workerId: string): string {
  return `BADGE-${workerId.trim().toUpperCase()}`;
}

function resolveWorkerRole(workerId: string): string {
  const cachedProfile = findCachedProfileByWorkerId(workerId);
  if (cachedProfile?.jobTitle?.trim()) {
    return cachedProfile.jobTitle.trim();
  }
  if (cachedProfile?.role === 'manager') {
    return 'Site Manager';
  }
  return 'Worker';
}

function deriveAttendanceStatus(
  worker: WorkerAttendanceSummary,
  attendanceByWorker: Readonly<Record<string, AttendanceStatus>>,
): SiteLeadAttendanceStatus {
  if (worker.currentStatus === 'on_site') {
    return 'IN';
  }
  if (worker.currentStatus === 'checked_out') {
    return 'OUT';
  }
  if (attendanceByWorker[worker.workerId] === 'CHECKED_OUT') {
    return 'OUT';
  }
  return 'UNKNOWN';
}

function deriveLastEventTimestamp(
  worker: WorkerAttendanceSummary,
): number | null {
  let latest: number | null =
    worker.lastCheckOutAt ?? worker.firstCheckInAt ?? null;
  for (const session of worker.sessions) {
    const candidate = session.checkOutAt ?? session.checkInAt;
    if (candidate !== null && (latest === null || candidate > latest)) {
      latest = candidate;
    }
  }
  return latest;
}

/** Maps site attendance summaries into typed Site Lead worker candidates. */
export function buildSiteLeadCandidates(
  workers: readonly WorkerAttendanceSummary[],
  attendanceByWorker: Readonly<Record<string, AttendanceStatus>>,
): SiteLeadWorkerCandidate[] {
  return workers.map(worker => ({
    workerId: worker.workerId,
    badgeId: formatWorkerBadgeId(worker.workerId),
    name: worker.workerName,
    role: resolveWorkerRole(worker.workerId),
    siteId: worker.siteId,
    attendanceStatus: deriveAttendanceStatus(worker, attendanceByWorker),
    lastEventAt: deriveLastEventTimestamp(worker),
  }));
}

/**
 * Merges live roster candidates (`W001`..) with the deterministic 1,000+ mock
 * worker directory (`W1001`..), guaranteeing zero duplicate `workerId`s and
 * reflecting live check-in/out status for every worker.
 */
export function mergeSiteLeadWorkerDirectory(
  rosterCandidates: readonly SiteLeadWorkerCandidate[],
  attendanceByWorker: Readonly<Record<string, AttendanceStatus>>,
  activityLog: readonly ActivityLogEntry[] = [],
  mockDirectory: readonly SiteLeadWorkerCandidate[] = getMockSiteLeadWorkers(),
): SiteLeadWorkerCandidate[] {
  const seenIds = new Set<string>();
  const merged: SiteLeadWorkerCandidate[] = [];

  for (const candidate of rosterCandidates) {
    const key = candidate.workerId.toUpperCase();
    if (!seenIds.has(key)) {
      seenIds.add(key);
      merged.push(candidate);
    }
  }

  // Index latest timestamp per worker in O(log) instead of O(N*M) scans.
  const latestEventByWorker = new Map<string, number>();
  for (const entry of activityLog) {
    if (!latestEventByWorker.has(entry.workerId)) {
      latestEventByWorker.set(entry.workerId, entry.timestamp);
    }
  }

  for (const mockWorker of mockDirectory) {
    const key = mockWorker.workerId.toUpperCase();
    if (seenIds.has(key)) {
      continue;
    }
    seenIds.add(key);

    const liveStatus = attendanceByWorker[mockWorker.workerId];
    const lastEventAt = latestEventByWorker.get(mockWorker.workerId) ?? null;

    if (liveStatus === undefined && lastEventAt === null) {
      // Reuse the immutable mock object reference to preserve React.memo hits.
      merged.push(mockWorker);
      continue;
    }

    merged.push({
      ...mockWorker,
      attendanceStatus:
        liveStatus === 'CHECKED_IN'
          ? 'IN'
          : liveStatus === 'CHECKED_OUT'
          ? 'OUT'
          : mockWorker.attendanceStatus,
      lastEventAt,
    });
  }

  return merged;
}

/** Deduplicates a worker candidate list by `workerId`, keeping first occurrence. */
export function deduplicateSiteLeadWorkers(
  items: readonly SiteLeadWorkerCandidate[],
): SiteLeadWorkerCandidate[] {
  const seen = new Set<string>();
  const unique: SiteLeadWorkerCandidate[] = [];
  for (const item of items) {
    const key = item.workerId.toUpperCase();
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(item);
    }
  }
  return unique;
}

/** Filters workers by name, worker ID, badge ID, role, or site ID. */
export function searchSiteLeadWorkers(
  candidates: readonly SiteLeadWorkerCandidate[],
  query: string,
): SiteLeadWorkerCandidate[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    return [...candidates];
  }
  return candidates.filter(candidate =>
    [
      candidate.name,
      candidate.workerId,
      candidate.badgeId,
      candidate.role,
      candidate.siteId,
    ].some(field => field.toLowerCase().includes(normalized)),
  );
}

/**
 * Paginated worker search helper designed for 1,000+ records and compatible
 * with the W3-05 remote debounced search & pagination contract.
 * Returns deduplicated items up to `page * pageSize`.
 */
export function querySiteLeadWorkers(
  candidates: readonly SiteLeadWorkerCandidate[],
  params: SiteLeadWorkerSearchParams,
): SiteLeadWorkerSearchPage {
  const safePage = Math.max(1, Math.floor(params.page));
  const safePageSize = Math.max(1, Math.floor(params.pageSize));
  const scoped = params.siteId
    ? candidates.filter(candidate => candidate.siteId === params.siteId)
    : candidates;
  const matched = deduplicateSiteLeadWorkers(
    searchSiteLeadWorkers(scoped, params.query),
  );
  const endIndex = safePage * safePageSize;

  return {
    items: matched.slice(0, endIndex),
    total: matched.length,
    page: safePage,
    pageSize: safePageSize,
    hasMore: endIndex < matched.length,
  };
}

/** Resolves a scanned worker QR pass or manual badge/worker ID against the site roster. */
export function resolveSiteLeadWorkerScan(
  rawInput: string,
  candidates: readonly SiteLeadWorkerCandidate[],
  expectedSiteId: string = APP_CONFIG.CURRENT_SITE_ID,
  now: number = Date.now(),
): SiteLeadScanResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      status: 'error',
      code: 'INVALID_SCAN',
      message: 'Enter or scan a worker QR pass, worker ID, or badge code.',
    };
  }

  if (trimmed.startsWith('{')) {
    const validation = validateQrCode(trimmed, expectedSiteId, now);
    if (!validation.valid) {
      const code: SiteLeadScanErrorCode =
        validation.reason === 'EXPIRED'
          ? 'EXPIRED_PASS'
          : validation.reason === 'WRONG_SITE'
          ? 'WRONG_SITE'
          : 'INVALID_SCAN';
      return {
        status: 'error',
        code,
        message: validation.message,
      };
    }

    const { payload } = validation;
    const normalizedWorkerId = payload.workerId.toUpperCase();
    const existing = candidates.find(
      candidate => candidate.workerId.toUpperCase() === normalizedWorkerId,
    );

    if (existing) {
      return {
        status: 'matched',
        worker: existing,
        payload,
        matchedBy: 'qr',
      };
    }

    const cachedProfile = findCachedProfileByWorkerId(payload.workerId);
    return {
      status: 'matched',
      worker: {
        workerId: payload.workerId,
        badgeId: formatWorkerBadgeId(payload.workerId),
        name: cachedProfile?.name ?? payload.workerId,
        role: resolveWorkerRole(payload.workerId),
        siteId: payload.siteId,
        attendanceStatus: 'UNKNOWN',
        lastEventAt: null,
      },
      payload,
      matchedBy: 'qr',
    };
  }

  if (!BADGE_PATTERN.test(trimmed)) {
    return {
      status: 'error',
      code: 'INVALID_SCAN',
      message:
        'Invalid badge or QR code. Scan a valid worker pass or enter a worker ID (e.g. W001).',
    };
  }

  const normalized = trimmed.toUpperCase();
  const stripped = normalized.startsWith('BADGE-')
    ? normalized.slice(6)
    : normalized;

  const matched = candidates.find(
    candidate =>
      candidate.badgeId.toUpperCase() === normalized ||
      candidate.workerId.toUpperCase() === normalized ||
      candidate.workerId.toUpperCase() === stripped,
  );

  if (!matched) {
    return {
      status: 'error',
      code: 'NOT_FOUND',
      message: `Worker not found for "${trimmed}". Check the ID or search by name.`,
    };
  }

  if (matched.siteId && matched.siteId !== expectedSiteId) {
    return {
      status: 'error',
      code: 'WRONG_SITE',
      message: `Wrong site. Expected ${expectedSiteId}, got ${matched.siteId}.`,
    };
  }

  return {
    status: 'matched',
    worker: matched,
    payload: null,
    matchedBy: 'badge',
  };
}

/** Submits a Site Lead attendance transition via the Axios API client. */
export async function submitSiteLeadAttendanceApi(
  request: SiteLeadAttendanceApiRequest,
): Promise<SiteLeadAttendanceApiResponse> {
  const { data } = await apiClient.post<SiteLeadAttendanceApiResponse>(
    '/site-lead/attendance',
    request,
  );
  return data;
}

/**
 * Records an explicit CHECK_IN or CHECK_OUT for a worker in Site Lead mode.
 * Detects conflicting duplicate transitions unless `allowOverride` is true,
 * persists locally via `useGateStore`, submits via Axios + MQTT when online,
 * and queues into `useSiteLeadStore` for retry if offline or sync fails.
 */
export async function executeSiteLeadTransition({
  worker,
  action,
  gateId = SITE_LEAD_DEFAULT_GATE_ID,
  isOnline,
  allowOverride = false,
  now = Date.now(),
}: ExecuteSiteLeadTransitionParams): Promise<SiteLeadTransitionResult> {
  if (worker.siteId && worker.siteId !== APP_CONFIG.CURRENT_SITE_ID) {
    return {
      status: 'error',
      message: `Wrong site. Expected ${APP_CONFIG.CURRENT_SITE_ID}, got ${worker.siteId}.`,
    };
  }

  if (!allowOverride) {
    if (action === 'CHECK_IN' && worker.attendanceStatus === 'IN') {
      return {
        status: 'conflict',
        conflict: {
          code: 'CONFLICT_ALREADY_IN',
          worker,
          requestedAction: action,
          message: `${worker.name} is already checked in on site. Confirm override to record another check-in.`,
        },
      };
    }

    if (action === 'CHECK_OUT' && worker.attendanceStatus === 'OUT') {
      return {
        status: 'conflict',
        conflict: {
          code: 'CONFLICT_ALREADY_OUT',
          worker,
          requestedAction: action,
          message: `${worker.name} is already checked out. Confirm override to record another check-out.`,
        },
      };
    }
  }

  const entry = useGateStore.getState().recordExplicitAttendance({
    workerId: worker.workerId,
    workerName: worker.name,
    siteId: worker.siteId || APP_CONFIG.CURRENT_SITE_ID,
    action,
    now,
  });

  const verb = action === 'CHECK_IN' ? 'checked in' : 'checked out';

  if (!isOnline) {
    const queuedItem: SiteLeadQueuedAction = {
      id: entry.id,
      entry,
      workerName: worker.name,
      gateId,
      queuedAt: now,
      lastError: 'Offline — queued locally for sync.',
    };
    useSiteLeadStore.getState().enqueueAction(queuedItem);
    return {
      status: 'recorded',
      entry,
      gateId,
      syncStatus: 'QUEUED_OFFLINE',
      overridden: allowOverride,
      message: `${worker.name} ${verb} at ${gateId} (queued offline).`,
    };
  }

  try {
    await submitSiteLeadAttendanceApi({
      entryId: entry.id,
      workerId: entry.workerId,
      workerName: worker.name,
      siteId: entry.siteId,
      gateId,
      action: entry.action,
      timestamp: entry.timestamp,
      overridden: allowOverride,
    });
    await shareAttendanceEntry(entry);

    if (useSiteLeadStore.getState().queuedActions.length === 0) {
      useSiteLeadStore.getState().setLastSyncError(null);
    }
    return {
      status: 'recorded',
      entry,
      gateId,
      syncStatus: 'SYNCED',
      overridden: allowOverride,
      message: `${worker.name} ${verb} at ${gateId}.`,
    };
  } catch (error) {
    const apiError = mapApiError(error);
    const errorMessage =
      apiError.message || 'Unable to sync attendance action.';
    useSiteLeadStore.getState().enqueueAction({
      id: entry.id,
      entry,
      workerName: worker.name,
      gateId,
      queuedAt: now,
      lastError: errorMessage,
    });
    useSiteLeadStore.getState().setLastSyncError(errorMessage);
    return {
      status: 'recorded',
      entry,
      gateId,
      syncStatus: 'QUEUED_OFFLINE',
      overridden: allowOverride,
      message: `${worker.name} ${verb} locally. Sync queued for retry.`,
    };
  }
}

/** Retries all queued Site Lead attendance actions oldest-first. */
export async function retrySiteLeadQueue(
  isOnline: boolean,
): Promise<SiteLeadQueueRetryResult> {
  const { queuedActions, setQueuedActions, setLastSyncError } =
    useSiteLeadStore.getState();

  if (queuedActions.length === 0) {
    setLastSyncError(null);
    return {
      syncedCount: 0,
      remainingCount: 0,
      error: null,
    };
  }

  if (!isOnline) {
    const offlineError =
      'No internet connection. Queued actions will sync when back online.';
    setLastSyncError(offlineError);
    return {
      syncedCount: 0,
      remainingCount: queuedActions.length,
      error: offlineError,
    };
  }

  let syncedCount = 0;
  let lastError: string | null = null;
  const remaining: SiteLeadQueuedAction[] = [];

  for (const item of [...queuedActions].reverse()) {
    try {
      await submitSiteLeadAttendanceApi({
        entryId: item.entry.id,
        workerId: item.entry.workerId,
        workerName: item.workerName,
        siteId: item.entry.siteId,
        gateId: item.gateId,
        action: item.entry.action,
        timestamp: item.entry.timestamp,
        overridden: false,
      });
      await shareAttendanceEntry(item.entry);
      syncedCount += 1;
    } catch (error) {
      const apiError = mapApiError(error);
      const message = apiError.message || 'Unable to sync action.';
      lastError = message;
      remaining.push({
        ...item,
        lastError: message,
      });
    }
  }

  setQueuedActions(remaining.reverse());
  setLastSyncError(lastError);

  return {
    syncedCount,
    remainingCount: remaining.length,
    error: lastError,
  };
}
