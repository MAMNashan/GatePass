import { ActivityLogEntry, AttendanceAction, QrPassPayload } from './gatepass';

export type SiteLeadAttendanceStatus = 'IN' | 'OUT' | 'UNKNOWN';

export interface SiteLeadWorkerCandidate {
  workerId: string;
  badgeId: string;
  name: string;
  role: string;
  siteId: string;
  attendanceStatus: SiteLeadAttendanceStatus;
  lastEventAt: number | null;
}

export interface SiteLeadWorkerSearchParams {
  query: string;
  page: number;
  pageSize: number;
  siteId?: string;
}

export interface SiteLeadWorkerSearchPage {
  items: SiteLeadWorkerCandidate[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export type SiteLeadWorkerSearchAdapter = (
  params: SiteLeadWorkerSearchParams,
) => Promise<SiteLeadWorkerSearchPage> | SiteLeadWorkerSearchPage;

export interface SiteLeadAttendanceApiRequest {
  entryId: string;
  workerId: string;
  workerName: string;
  siteId: string;
  gateId: string;
  action: AttendanceAction;
  timestamp: number;
  overridden: boolean;
}

export interface SiteLeadAttendanceApiResponse {
  entryId: string;
  workerId: string;
  action: AttendanceAction;
  gateId: string;
  recordedAt: number;
  status: 'RECORDED';
}

export type SiteLeadScanErrorCode =
  | 'INVALID_SCAN'
  | 'EXPIRED_PASS'
  | 'WRONG_SITE'
  | 'NOT_FOUND';

export type SiteLeadScanResult =
  | {
      status: 'matched';
      worker: SiteLeadWorkerCandidate;
      payload: QrPassPayload | null;
      matchedBy: 'qr' | 'badge';
    }
  | {
      status: 'error';
      code: SiteLeadScanErrorCode;
      message: string;
    };

export type SiteLeadConflictCode =
  | 'CONFLICT_ALREADY_IN'
  | 'CONFLICT_ALREADY_OUT';

export interface SiteLeadConflictState {
  code: SiteLeadConflictCode;
  worker: SiteLeadWorkerCandidate;
  requestedAction: AttendanceAction;
  message: string;
}

export type SiteLeadSyncStatus = 'SYNCED' | 'QUEUED_OFFLINE';

export type SiteLeadTransitionResult =
  | {
      status: 'recorded';
      entry: ActivityLogEntry;
      gateId: string;
      syncStatus: SiteLeadSyncStatus;
      overridden: boolean;
      message: string;
    }
  | {
      status: 'conflict';
      conflict: SiteLeadConflictState;
    }
  | {
      status: 'error';
      message: string;
    };

export interface SiteLeadQueuedAction {
  id: string;
  entry: ActivityLogEntry;
  workerName: string;
  gateId: string;
  queuedAt: number;
  lastError: string | null;
}
