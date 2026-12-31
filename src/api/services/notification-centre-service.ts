import { useNotificationStore } from '../../store/use-notification-store';
import {
  AppNotification,
  NotificationDaySection,
  NotificationFilter,
  NotificationsApiResponse,
} from '../../types/notification';
import {
  compareUtcTimestampsDesc,
  formatDayGroupLabel,
  getDayBucketKey,
  TimestampInput,
  toUtcIsoString,
} from '../../utils/date-time';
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

/** Filters notifications by `ALL` or `UNREAD`, ordered newest first in UTC. */
export function filterNotifications(
  notifications: readonly AppNotification[],
  filter: NotificationFilter,
): AppNotification[] {
  const list =
    filter === 'UNREAD'
      ? notifications.filter(item => !item.read)
      : [...notifications];
  return list.sort((a, b) =>
    compareUtcTimestampsDesc(a.timestamp, b.timestamp),
  );
}

/**
 * Groups notifications chronologically by calendar day in `timeZone` (`Today`,
 * `Yesterday`, or formatted date), ordered newest day and newest item first,
 * without mutating source notifications.
 */
export function groupNotificationsByDay(
  notifications: readonly AppNotification[],
  now: TimestampInput = Date.now(),
  timeZone?: string,
): NotificationDaySection[] {
  if (notifications.length === 0) {
    return [];
  }

  const referenceIso = toUtcIsoString(now) ?? new Date().toISOString();
  const sorted = [...notifications].sort((a, b) =>
    compareUtcTimestampsDesc(a.timestamp, b.timestamp),
  );
  const sections: NotificationDaySection[] = [];

  for (const item of sorted) {
    const itemIso = toUtcIsoString(item.timestamp) ?? '';
    const dateKey = getDayBucketKey(itemIso, timeZone) || 'invalid';
    const title = formatDayGroupLabel(itemIso, referenceIso, timeZone);

    const previous = sections[sections.length - 1];
    if (previous && previous.dateKey === dateKey) {
      previous.data.push(item);
    } else {
      sections.push({
        title,
        dateKey,
        data: [item],
      });
    }
  }

  return sections;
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

/** Permanently removes a single notification from the local store. */
export function removeNotificationById(id: string): void {
  useNotificationStore.getState().deleteNotification(id);
}

/** Permanently removes all notifications from the local store. */
export function removeAllNotifications(): void {
  useNotificationStore.getState().clearAllNotifications();
}
