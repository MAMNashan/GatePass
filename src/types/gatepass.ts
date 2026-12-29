import { MarkSafeMethod } from './evacuation';

export type AttendanceAction = 'CHECK_IN' | 'CHECK_OUT';

export type AttendanceStatus = 'CHECKED_IN' | 'CHECKED_OUT';

export interface EmployeeProfile {
  workerId: string;
  name: string;
  department: string;
  siteId: string;
  role: string;
  active: boolean;
}

export interface QrPassPayload {
  workerId: string;
  siteId: string;
  issuedAt: number;
  expiresAt: number;
}

export type QrDenialReason =
  | 'EXPIRED'
  | 'WRONG_SITE'
  | 'INVALID_FORMAT'
  | 'MISSING_INFO'
  | 'INVALID_TIMESTAMP'
  | 'ALREADY_USED';

export type QrValidationResult =
  | {
      valid: true;
      payload: QrPassPayload;
    }
  | {
      valid: false;
      reason: QrDenialReason;
      message: string;
      payload?: Partial<QrPassPayload>;
    };

export interface ScanFeedback {
  id: string;
  status: 'ALLOWED' | 'DENIED';
  workerId?: string;
  workerName?: string;
  siteId?: string;
  action?: AttendanceAction;
  headline?: string;
  reason?: string;
  scannedAt: number;
}

export interface ActivityLogEntry {
  id: string;
  workerId: string;
  workerName?: string;
  siteId: string;
  action: AttendanceAction;
  timestamp: number;
  result: 'ALLOWED';
}

export interface AttendancePayload {
  id: string;
  workerId: string;
  siteId: string;
  action: AttendanceAction;
  timestamp: number;
}

export interface RawAttendancePayload {
  id?: unknown;
  workerId?: unknown;
  siteId?: unknown;
  action?: unknown;
  timestamp?: unknown;
}

/** Scans shared between manager phones. */
export interface RawAttendanceLog {
  entries?: unknown;
}

/** Site-wide totals shared with workers. Must never identify anyone. */
export interface SiteOccupancy {
  onSite: number;
  /** Unique workers who checked in on the day of `countedAt`. */
  checkedInToday: number;
  /** Time of the latest scan (or log clear) included in the totals. */
  asOf: number;
  countedAt: number;
}

export type RawSiteOccupancy = { [Key in keyof SiteOccupancy]?: unknown };

export type EvacuationEventStatus = 'ACTIVE' | 'CLEARED';

export interface EmergencyAlarm {
  alarmId: string;
  message: string;
  receivedAt: number;
  sequence?: number;
  issuedAt?: number;
  status?: EvacuationEventStatus;
  triggeredBy?: string;
}

export interface RawEvacuationPayload {
  alarmId?: unknown;
  message?: unknown;
  sequence?: unknown;
  issuedAt?: unknown;
  status?: unknown;
  triggeredBy?: unknown;
  scope?: unknown;
}

export type MqttConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';

export type MqttIndicatorState = 'connected' | 'reconnecting' | 'offline';

export type MarkSafeStatus = 'idle' | 'publishing' | 'confirmed' | 'failed';

export type MarkSafeQueueItemStatus = 'pending' | 'sent' | 'failed';

export interface MarkSafeQueueItem {
  id: string;
  alarmId: string;
  workerId: string;
  workerName?: string;
  timestamp: number;
  status: MarkSafeQueueItemStatus;
  attempts: number;
  lastAttemptAt: number | null;
  sentAt: number | null;
  lastError: string | null;
}

export interface MarkSafePayload {
  workerId: string;
  time: number;
  alarmId?: string;
  name?: string;
  timestamp?: number;
  method?: MarkSafeMethod;
}

export interface RawMarkSafePayload {
  alarmId?: unknown;
  workerId?: unknown;
  workerName?: unknown;
  name?: unknown;
  time?: unknown;
  timestamp?: unknown;
  method?: unknown;
}

/** Sent to a worker's phone after a manager scans their evacuation pass. */
export interface SafeConfirmation {
  alarmId: string;
  workerId: string;
  time: number;
}

export interface MarkedSafeEntry {
  alarmId?: string;
  workerId: string;
  workerName?: string;
  time: number;
  method?: MarkSafeMethod;
}

export interface EvacuationPublishPayload {
  alarmId: string;
  message: string;
  siteId: string;
  issuedAt: number;
  sequence?: number;
  triggeredBy?: string;
  status: 'ACTIVE';
}

export interface GateUnlockPayload {
  siteId: string;
  alarmId: string;
  triggeredBy: string;
  action: 'UNLOCK_ALL';
  issuedAt: number;
}

export interface PresencePayload {
  clientId: string;
  status: 'online' | 'offline';
  reason: 'connected' | 'graceful_disconnect' | 'unexpected_disconnect';
  timestamp: number;
}

export type RootTab =
  | 'WorkerPass'
  | 'GateScanner'
  | 'Activity'
  | 'Emergency'
  | 'Profile';
