import { useCallback, useMemo, useState } from 'react';
import { mapApiError } from '../api/api-error';
import {
  countUnreadNotifications,
  filterNotifications,
  groupNotificationsByDay,
  refreshNotificationCentre,
  removeAllNotifications,
  removeNotificationById,
} from '../api/services/notification-centre-service';
import { useNotificationStore } from '../store/use-notification-store';
import {
  AppNotification,
  NotificationDaySection,
  NotificationFilter,
} from '../types/notification';

export interface NotificationCentreController {
  notifications: AppNotification[];
  filteredNotifications: AppNotification[];
  sections: NotificationDaySection[];
  unreadCount: number;
  filter: NotificationFilter;
  setFilter: (next: NotificationFilter) => void;
  refreshing: boolean;
  error: string | null;
  selectedNotification: AppNotification | null;
  isDeleteAllConfirmVisible: boolean;
  pendingDeleteNotification: AppNotification | null;
  swipeResetToken: number;
  handleRefresh: () => Promise<void>;
  handlePressNotification: (notification: AppNotification) => void;
  handleMarkAsRead: (id: string) => void;
  handleMarkAllAsRead: () => void;
  openDeleteAllConfirm: () => void;
  closeDeleteAllConfirm: () => void;
  confirmDeleteAll: () => void;
  requestDeleteNotification: (notification: AppNotification) => void;
  cancelDeleteNotification: () => void;
  confirmDeleteNotification: () => void;
  clearError: () => void;
}

/**
 * Decoupled state and orchestration hook for W3-08 Notification Centre.
 * Manages read/unread transitions, day-grouped sections, filter state,
 * single-item and bulk delete confirmations, selection preview, and refresh.
 */
export function useNotificationCentre(): NotificationCentreController {
  const notifications = useNotificationStore(state => state.notifications);
  const markAsRead = useNotificationStore(state => state.markAsRead);
  const markAllAsRead = useNotificationStore(state => state.markAllAsRead);

  const [filter, setFilter] = useState<NotificationFilter>('ALL');
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isDeleteAllConfirmVisible, setIsDeleteAllConfirmVisible] =
    useState(false);
  const [pendingDeleteNotification, setPendingDeleteNotification] =
    useState<AppNotification | null>(null);
  const [swipeResetToken, setSwipeResetToken] = useState(0);

  const unreadCount = useMemo(
    () => countUnreadNotifications(notifications),
    [notifications],
  );

  const filteredNotifications = useMemo(
    () => filterNotifications(notifications, filter),
    [filter, notifications],
  );

  const sections = useMemo(
    () => groupNotificationsByDay(filteredNotifications),
    [filteredNotifications],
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

  const handleMarkAsRead = useCallback(
    (id: string) => {
      markAsRead(id);
    },
    [markAsRead],
  );

  const handleMarkAllAsRead = useCallback(() => {
    if (unreadCount === 0) {
      return;
    }
    markAllAsRead();
  }, [markAllAsRead, unreadCount]);

  const openDeleteAllConfirm = useCallback(() => {
    if (notifications.length === 0) {
      return;
    }
    setIsDeleteAllConfirmVisible(true);
  }, [notifications.length]);

  const closeDeleteAllConfirm = useCallback(() => {
    setIsDeleteAllConfirmVisible(false);
  }, []);

  const confirmDeleteAll = useCallback(() => {
    removeAllNotifications();
    setSelectedId(null);
    setPendingDeleteNotification(null);
    setIsDeleteAllConfirmVisible(false);
  }, []);

  const requestDeleteNotification = useCallback(
    (notification: AppNotification) => {
      setPendingDeleteNotification(notification);
    },
    [],
  );

  const cancelDeleteNotification = useCallback(() => {
    setPendingDeleteNotification(null);
    setSwipeResetToken(prev => prev + 1);
  }, []);

  const confirmDeleteNotification = useCallback(() => {
    if (!pendingDeleteNotification) {
      return;
    }
    const targetId = pendingDeleteNotification.id;
    removeNotificationById(targetId);
    setSelectedId(prev => (prev === targetId ? null : prev));
    setPendingDeleteNotification(null);
    setSwipeResetToken(prev => prev + 1);
  }, [pendingDeleteNotification]);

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
    sections,
    unreadCount,
    filter,
    setFilter,
    refreshing,
    error,
    selectedNotification,
    isDeleteAllConfirmVisible,
    pendingDeleteNotification,
    swipeResetToken,
    handleRefresh,
    handlePressNotification,
    handleMarkAsRead,
    handleMarkAllAsRead,
    openDeleteAllConfirm,
    closeDeleteAllConfirm,
    confirmDeleteAll,
    requestDeleteNotification,
    cancelDeleteNotification,
    confirmDeleteNotification,
    clearError,
  };
}
