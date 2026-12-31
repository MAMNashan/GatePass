import { AttendanceAction } from './gatepass';

export type NotificationCategory =
  | 'ATTENDANCE'
  | 'SAFETY'
  | 'VISITOR'
  | 'SYSTEM';

export type NotificationFilter = 'ALL' | 'UNREAD';

export interface AppNotification {
  id: string;
  workerId?: string;
  title: string;
  /** Notification body copy rendered in the Notification Centre. */
  body: string;
  /** Explicit attendance message alias (populated for attendance notifications). */
  message?: string;
  category: NotificationCategory;
  action?: AttendanceAction;
  siteId: string;
  siteName?: string;
  timestamp: number;
  read: boolean;
}

export interface AttendanceNotificationInput {
  id?: string;
  entryId?: string;
  workerId: string;
  workerName?: string;
  action: AttendanceAction;
  siteId: string;
  siteName?: string;
  timestamp?: number;
}

export interface SimulatedAttendancePushPayload {
  channel: 'fcm-attendance-preview';
  toTopic: string;
  notification: {
    title: string;
    body: string;
  };
  data: {
    type: 'ATTENDANCE_UPDATE';
    notificationId: string;
    workerId: string;
    action: AttendanceAction;
    siteId: string;
    siteName: string;
    timestamp: string;
  };
}

export interface DispatchAttendanceNotificationResult {
  dispatched: boolean;
  deduplicated: boolean;
  notification: AppNotification | null;
  pushPayload: SimulatedAttendancePushPayload | null;
}

export type LocalNotificationBannerHandler = (
  notification: AppNotification,
  pushPayload: SimulatedAttendancePushPayload,
) => void;

export interface NotificationDaySection {
  title: string;
  dateKey: string;
  data: AppNotification[];
}

export interface NotificationsApiResponse {
  notifications: AppNotification[];
  fetchedAt: number;
}
