import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { APP_CONFIG } from '../constants/config';
import { AppNotification } from '../types/notification';

const STORAGE_KEY = 'gatepass-notifications-v1';
const MAX_NOTIFICATIONS = 200;
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

/** Builds deterministic default notifications for the Notification Centre. */
export function createSeedNotifications(
  now: number = Date.now(),
): AppNotification[] {
  return [
    {
      id: 'notif-shift-checkin',
      title: 'Check-in confirmed at Main Gate',
      body: 'Your gate pass scan at SITE-1 was verified and synced to site attendance.',
      category: 'ATTENDANCE',
      siteId: APP_CONFIG.CURRENT_SITE_ID,
      timestamp: now - 12 * MINUTE_MS,
      read: false,
    },
    {
      id: 'notif-safety-brief',
      title: 'Daily muster point reminder',
      body: 'North Assembly Point is active for all SITE-1 personnel and escorted visitors today.',
      category: 'SAFETY',
      siteId: APP_CONFIG.CURRENT_SITE_ID,
      timestamp: now - 2 * HOUR_MS,
      read: false,
    },
    {
      id: 'notif-visitor-arrival',
      title: 'Visitor badge issued at Reception',
      body: 'Pre-registered visitor check-in completed for Host Nadia Wickrama at SITE-1.',
      category: 'VISITOR',
      siteId: APP_CONFIG.CURRENT_SITE_ID,
      timestamp: now - 5 * HOUR_MS,
      read: false,
    },
    {
      id: 'notif-sync-complete',
      title: 'Offline queue synced',
      body: 'All queued gate attendance events from earlier shifts have been uploaded.',
      category: 'SYSTEM',
      siteId: APP_CONFIG.CURRENT_SITE_ID,
      timestamp: now - 26 * HOUR_MS,
      read: true,
    },
  ];
}

export interface NotificationStoreState {
  notifications: AppNotification[];
  lastRefreshedAt: number | null;
  foregroundBanner: AppNotification | null;

  addNotification: (notification: AppNotification) => void;
  recordAttendanceNotification: (notification: AppNotification) => void;
  markAsRead: (id: string) => void;
  markAllAsRead: () => void;
  deleteNotification: (id: string) => void;
  mergeNotifications: (
    incoming: readonly AppNotification[],
    refreshedAt?: number,
  ) => void;
  setForegroundBanner: (notification: AppNotification | null) => void;
  dismissForegroundBanner: () => void;
  clearAllNotifications: () => void;
  resetNotifications: (now?: number) => void;
}

function prependNotification(
  existing: readonly AppNotification[],
  incoming: AppNotification,
): AppNotification[] {
  if (existing.some(item => item.id === incoming.id)) {
    return [...existing];
  }
  return [incoming, ...existing].slice(0, MAX_NOTIFICATIONS);
}

export const useNotificationStore = create<NotificationStoreState>()(
  persist(
    set => ({
      notifications: createSeedNotifications(),
      lastRefreshedAt: null,
      foregroundBanner: null,

      addNotification: (notification: AppNotification) =>
        set(state => ({
          notifications: prependNotification(state.notifications, notification),
        })),

      recordAttendanceNotification: (notification: AppNotification) =>
        set(state => ({
          notifications: prependNotification(state.notifications, notification),
        })),

      markAsRead: (id: string) =>
        set(state => ({
          notifications: state.notifications.map(item =>
            item.id === id && !item.read ? { ...item, read: true } : item,
          ),
        })),

      markAllAsRead: () =>
        set(state => ({
          notifications: state.notifications.map(item =>
            item.read ? item : { ...item, read: true },
          ),
        })),

      deleteNotification: (id: string) =>
        set(state => ({
          notifications: state.notifications.filter(item => item.id !== id),
          foregroundBanner:
            state.foregroundBanner?.id === id ? null : state.foregroundBanner,
        })),

      mergeNotifications: (
        incoming: readonly AppNotification[],
        refreshedAt: number = Date.now(),
      ) =>
        set(state => {
          const byId = new Map<string, AppNotification>();

          for (const existing of state.notifications) {
            byId.set(existing.id, existing);
          }

          for (const item of incoming) {
            const existing = byId.get(item.id);
            byId.set(item.id, {
              ...item,
              // Never regress a notification the user already read locally.
              read: existing ? existing.read || item.read : item.read,
            });
          }

          const merged = [...byId.values()]
            .sort((a, b) => b.timestamp - a.timestamp)
            .slice(0, MAX_NOTIFICATIONS);

          return {
            notifications: merged,
            lastRefreshedAt: refreshedAt,
          };
        }),

      setForegroundBanner: (notification: AppNotification | null) =>
        set({ foregroundBanner: notification }),

      dismissForegroundBanner: () => set({ foregroundBanner: null }),

      clearAllNotifications: () =>
        set({
          notifications: [],
          lastRefreshedAt: null,
          foregroundBanner: null,
        }),

      resetNotifications: (now: number = Date.now()) =>
        set({
          notifications: createSeedNotifications(now),
          lastRefreshedAt: null,
          foregroundBanner: null,
        }),
    }),
    {
      name: STORAGE_KEY,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: state => ({
        notifications: state.notifications,
        lastRefreshedAt: state.lastRefreshedAt,
      }),
    },
  ),
);
