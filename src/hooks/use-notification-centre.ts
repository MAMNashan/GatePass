import { useCallback, useMemo, useState } from 'react';
import { mapApiError } from '../api/api-error';
import {
  countUnreadNotifications,
  filterNotifications,
  refreshNotificationCentre,
} from '../api/services/notification-centre-service';
import { useNotificationStore } from '../store/use-notification-store';
import { AppNotification, NotificationFilter } from '../types/notification';

export interface NotificationCentreController {
  notifications: AppNotification[];
  filteredNotifications: AppNotification[];
  unreadCount: number;
  filter: NotificationFilter;
  setFilter: (next: NotificationFilter) => void;
  refreshing: boolean;
  error: string | null;
  selectedNotification: AppNotification | null;
  handleRefresh: () => Promise<void>;
  handlePressNotification: (notification: AppNotification) => void;
  handleMarkAllAsRead: () => void;
  clearError: () => void;
}

/**
 * Decoupled state and orchestration hook for W3-08 Notification Centre.
 * Manages read/unread transitions, filter state, selection preview, and
 * pull-to-refresh against the Axios notification service.
 */
export function useNotificationCentre(): NotificationCentreController {
  const notifications = useNotificationStore(state => state.notifications);
  const markAsRead = useNotificationStore(state => state.markAsRead);
  const markAllAsRead = useNotificationStore(state => state.markAllAsRead);

  const [filter, setFilter] = useState<NotificationFilter>('ALL');
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const unreadCount = useMemo(
    () => countUnreadNotifications(notifications),
    [notifications],
  );

  const filteredNotifications = useMemo(
    () => filterNotifications(notifications, filter),
    [filter, notifications],
  );

  const selectedNotification = useMemo(() => {
    if (!selectedId) {
      return filteredNotifications[0] ?? null;
    }
    return (
      notifications.find(item => item.id === selectedId) ??
      filteredNotifications[0] ??
      null
    );
  }, [filteredNotifications, notifications, selectedId]);

  const handlePressNotification = useCallback(
    (notification: AppNotification) => {
      if (!notification.read) {
        markAsRead(notification.id);
      }
      setSelectedId(notification.id);
    },
    [markAsRead],
  );

  const handleMarkAllAsRead = useCallback(() => {
    if (unreadCount === 0) {
      return;
    }
    markAllAsRead();
  }, [markAllAsRead, unreadCount]);

  const handleRefresh = useCallback(async (): Promise<void> => {
    setRefreshing(true);
    setError(null);
    try {
      await refreshNotificationCentre();
    } catch (err) {
      setError(mapApiError(err).message);
    } finally {
      setRefreshing(false);
    }
  }, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  return {
    notifications,
    filteredNotifications,
    unreadCount,
    filter,
    setFilter,
    refreshing,
    error,
    selectedNotification,
    handleRefresh,
    handlePressNotification,
    handleMarkAllAsRead,
    clearError,
  };
}
