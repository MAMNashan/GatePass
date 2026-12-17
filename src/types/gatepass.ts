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

export interface EmergencyAlarm {
  alarmId: string;
  message: string;
  receivedAt: number;
}

export type MqttConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';

export type MarkSafeStatus = 'idle' | 'publishing' | 'confirmed' | 'failed';

export interface MarkSafePayload {
  workerId: string;
  time: number;
}

export type RootTab =
  | 'WorkerPass'
  | 'GateScanner'
  | 'Activity'
  | 'Emergency'
  | 'Profile';
