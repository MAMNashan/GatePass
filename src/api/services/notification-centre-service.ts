import { useNotificationStore } from '../../store/use-notification-store';
import {
  AppNotification,
  NotificationFilter,
  NotificationsApiResponse,
} from '../../types/notification';
import { apiClient } from '../mocks/mock-api';

export {
  ATTENDANCE_NOTIFICATION_DEDUPE_MS,
  buildSimulatedAttendancePushPayload,
  dispatchAttendanceNotification,
  emitSimulatedLocalAttendancePush,
  formatAttendanceNotificationContent,
  registerLocalNotificationHandler,
  resetAttendanceNotificationDedupeForTests,
} from './attendance-notification-dispatch';

/** Counts unread items in a notification list. */
export function countUnreadNotifications(
  notifications: readonly AppNotification[],
): number {
  let count = 0;
  for (const item of notifications) {
    if (!item.read) {
      count += 1;
    }
  }
  return count;
}

/** Filters notifications by `ALL` or `UNREAD`, ordered newest first. */
export function filterNotifications(
  notifications: readonly AppNotification[],
  filter: NotificationFilter,
): AppNotification[] {
  const list =
    filter === 'UNREAD'
      ? notifications.filter(item => !item.read)
      : [...notifications];
  return list.sort((a, b) => b.timestamp - a.timestamp);
}

/** Fetches the latest notifications via the Axios mock API client. */
export async function fetchNotifications(): Promise<NotificationsApiResponse> {
  const { data } = await apiClient.get<NotificationsApiResponse>(
    '/notifications',
  );
  return data;
}

/** Refreshes the Notification Centre store while preserving locally-read items. */
export async function refreshNotificationCentre(): Promise<AppNotification[]> {
  const response = await fetchNotifications();
  useNotificationStore
    .getState()
    .mergeNotifications(response.notifications, response.fetchedAt);
  return useNotificationStore.getState().notifications;
}
