export type NotificationCategory =
  | 'ATTENDANCE'
  | 'SAFETY'
  | 'VISITOR'
  | 'SYSTEM';

export type NotificationFilter = 'ALL' | 'UNREAD';

export interface AppNotification {
  id: string;
  title: string;
  body: string;
  category: NotificationCategory;
  siteId: string;
  timestamp: number;
  read: boolean;
}

export interface NotificationsApiResponse {
  notifications: AppNotification[];
  fetchedAt: number;
}
