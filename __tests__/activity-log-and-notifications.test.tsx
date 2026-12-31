import React from 'react';
import { PanResponder, PanResponderCallbacks } from 'react-native';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { apiClient } from '../src/api/mocks/mock-api';
import {
  extractAvailableSites,
  filterActivityEntries,
  groupActivityEntriesByDay,
  resolveActivitySyncStatus,
} from '../src/api/services/activity-log-service';
import {
  countUnreadNotifications,
  filterNotifications,
  groupNotificationsByDay,
  refreshNotificationCentre,
} from '../src/api/services/notification-centre-service';
import {
  NotificationRow,
  resolveNotificationSwipeRelease,
  SWIPE_CONFIRM_THRESHOLD,
  SWIPE_OPEN_THRESHOLD,
} from '../src/components/notification-row';
import { APP_CONFIG } from '../src/constants/config';
import { ActivityLogScreen } from '../src/screens/activity-log-screen';
import { NotificationCentreScreen } from '../src/screens/notification-centre-screen';
import { useAuthStore } from '../src/store/use-auth-store';
import { useGateStore } from '../src/store/use-gate-store';
import { useNotificationStore } from '../src/store/use-notification-store';
import { useSiteLeadStore } from '../src/store/use-site-lead-store';
import { ActivityLogEntry } from '../src/types/gatepass';
import {
  AppNotification,
  NotificationsApiResponse,
} from '../src/types/notification';
import { formatDate } from '../src/utils/date-formatter';

jest.mock('@react-native-async-storage/async-storage', () => {
  let store: Record<string, string> = {};
  return {
    __esModule: true,
    default: {
      getItem: jest.fn(async (key: string) => store[key] ?? null),
      setItem: jest.fn(async (key: string, value: string) => {
        store[key] = value;
      }),
      removeItem: jest.fn(async (key: string) => {
        delete store[key];
      }),
      clear: jest.fn(async () => {
        store = {};
      }),
    },
  };
});

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

const mockWindow = { width: 1024, height: 768, scale: 2, fontScale: 1 };

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

function makeEntry(overrides: Partial<ActivityLogEntry>): ActivityLogEntry {
  return {
    id: 'entry-1',
    workerId: 'W001',
    workerName: 'Alex Perera',
    siteId: APP_CONFIG.CURRENT_SITE_ID,
    action: 'CHECK_IN',
    timestamp: Date.now(),
    result: 'ALLOWED',
    ...overrides,
  };
}

describe('W3-07 activity-log-service (day grouping, filtering, sync status)', () => {
  const fixedNow = new Date(2026, 11, 31, 15, 0, 0).getTime();

  test('groups unsorted events chronologically by day (Today, Yesterday, formatted date), newest first', () => {
    const olderTs = fixedNow - 10 * DAY_MS;
    const yesterdayTs = fixedNow - DAY_MS;
    const todayEarlyTs = fixedNow - 2 * HOUR_MS;
    const todayLateTs = fixedNow - HOUR_MS;

    const entries: ActivityLogEntry[] = [
      makeEntry({ id: 'old', timestamp: olderTs }),
      makeEntry({ id: 'today-early', timestamp: todayEarlyTs }),
      makeEntry({ id: 'yesterday', timestamp: yesterdayTs }),
      makeEntry({ id: 'today-late', timestamp: todayLateTs }),
    ];

    const sections = groupActivityEntriesByDay(entries, fixedNow);

    expect(sections.map(s => s.title)).toEqual([
      'Today',
      'Yesterday',
      formatDate(olderTs),
    ]);
    expect(sections[0].data.map(e => e.id)).toEqual([
      'today-late',
      'today-early',
    ]);
    expect(sections[1].data.map(e => e.id)).toEqual(['yesterday']);
    expect(sections[2].data.map(e => e.id)).toEqual(['old']);
  });

  test('filters by event type, site, date range and resolves sync status', () => {
    const entries: ActivityLogEntry[] = [
      makeEntry({
        id: 'e-today-in',
        action: 'CHECK_IN',
        siteId: 'SITE-1',
        timestamp: fixedNow - HOUR_MS,
      }),
      makeEntry({
        id: 'e-today-out',
        action: 'CHECK_OUT',
        siteId: 'SITE-2',
        timestamp: fixedNow - 2 * HOUR_MS,
      }),
      makeEntry({
        id: 'e-week-in',
        action: 'CHECK_IN',
        siteId: 'SITE-1',
        timestamp: fixedNow - 3 * DAY_MS,
      }),
      makeEntry({
        id: 'e-old-in',
        action: 'CHECK_IN',
        siteId: 'SITE-1',
        timestamp: fixedNow - 14 * DAY_MS,
      }),
    ];

    expect(extractAvailableSites(entries)).toEqual(['SITE-1', 'SITE-2']);

    expect(
      filterActivityEntries(
        entries,
        { action: 'CHECK_OUT', siteId: 'ALL', dateRange: 'ALL' },
        fixedNow,
      ).map(e => e.id),
    ).toEqual(['e-today-out']);

    expect(
      filterActivityEntries(
        entries,
        { action: 'ALL', siteId: 'SITE-2', dateRange: 'TODAY' },
        fixedNow,
      ).map(e => e.id),
    ).toEqual(['e-today-out']);

    expect(
      filterActivityEntries(
        entries,
        { action: 'ALL', siteId: 'SITE-1', dateRange: 'LAST_7_DAYS' },
        fixedNow,
      ).map(e => e.id),
    ).toEqual(['e-today-in', 'e-week-in']);

    const pendingIds = new Set(['e-today-in']);
    expect(resolveActivitySyncStatus('e-today-in', pendingIds)).toBe('PENDING');
    expect(resolveActivitySyncStatus('e-today-out', pendingIds)).toBe('SYNCED');
  });
});

describe('W3-07 ActivityLogScreen (SectionList, filter chips, sync status, refresh, empty state)', () => {
  beforeEach(() => {
    mockWindow.width = 1024;
    mockWindow.height = 768;
    useAuthStore.setState({
      user: {
        id: 'user-site-manager',
        email: 'site.manager@example.com',
        name: 'Nadia Fernando',
        role: 'manager',
      },
      role: 'manager',
      tokens: null,
      isRestoring: false,
    });
    useSiteLeadStore.getState().resetSiteLeadQueue();
  });

  test('renders grouped day headers, Synced/Pending labels, filters by date/site with empty-state reset, and supports pull-to-refresh', async () => {
    const now = Date.now();
    const todayIn = makeEntry({
      id: 'today-pending',
      workerId: 'W001',
      workerName: 'Alex Perera',
      siteId: 'SITE-1',
      action: 'CHECK_IN',
      timestamp: now - 10 * 60_000,
    });
    const yesterdayOut = makeEntry({
      id: 'yesterday-synced',
      workerId: 'W002',
      workerName: 'Maya Silva',
      siteId: 'SITE-2',
      action: 'CHECK_OUT',
      timestamp: now - DAY_MS,
    });

    useGateStore.setState({
      activityLog: [todayIn, yesterdayOut],
      attendanceByWorker: { W001: 'CHECKED_IN', W002: 'CHECKED_OUT' },
      usedPasses: {},
      hasHydrated: true,
      storageError: null,
    });
    useSiteLeadStore.getState().enqueueAction({
      id: todayIn.id,
      entry: todayIn,
      workerName: 'Alex Perera',
      gateId: 'MAIN-GATE',
      queuedAt: now,
      lastError: 'Offline',
    });

    const onOpenNotifications = jest.fn();
    render(
      <ActivityLogScreen
        onOpenNotifications={onOpenNotifications}
        unreadNotificationCount={3}
      />,
    );

    // Day headers & Synced / Pending labels.
    expect(screen.getAllByText('Today').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Yesterday')).toBeTruthy();
    expect(
      screen.getByTestId('activity-sync-today-pending').props.children,
    ).toBe('Pending');
    expect(
      screen.getByTestId('activity-sync-yesterday-synced').props.children,
    ).toBe('Synced');

    // Notification bell button triggers callback and shows unread badge.
    expect(screen.getByTestId('notification-unread-badge')).toBeTruthy();
    fireEvent.press(screen.getByTestId('notification-bell-button'));
    expect(onOpenNotifications).toHaveBeenCalledTimes(1);

    // Site + date filters narrow to empty state -> 1-tap Reset filters restores feed.
    fireEvent.press(
      screen.getByRole('button', { name: 'Filter by date: Today' }),
    );
    fireEvent.press(
      screen.getByRole('button', { name: 'Filter by site: SITE-2' }),
    );
    expect(screen.getByText('No events match your filters')).toBeTruthy();

    fireEvent.press(screen.getByRole('button', { name: 'Reset filters' }));
    expect(screen.getByText('Maya Silva')).toBeTruthy();

    // Pull-to-refresh runs without crashing.
    const sectionList = screen.getByTestId('activity-section-list');
    await act(async () => {
      await sectionList.props.refreshControl.props.onRefresh();
    });
    expect(screen.getByTestId('activity-section-list')).toBeTruthy();
  });
});

describe('W3-08 NotificationCentreScreen & service (read/unread, mark all, pull-to-refresh, empty state)', () => {
  beforeEach(() => {
    mockWindow.width = 1024;
    mockWindow.height = 768;
    useNotificationStore.getState().resetNotifications();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('groups notifications by day, shows segmented counts, toggles read state via unread dot, and updates detail pane', () => {
    const notifications = useNotificationStore.getState().notifications;
    expect(countUnreadNotifications(notifications)).toBe(3);
    expect(filterNotifications(notifications, 'UNREAD')).toHaveLength(3);

    const grouped = groupNotificationsByDay(notifications);
    expect(grouped.map(section => section.title)).toEqual([
      'Today',
      'Yesterday',
    ]);

    const onBack = jest.fn();
    render(<NotificationCentreScreen onBack={onBack} />);

    expect(screen.getByTestId('notification-centre-tablet-grid')).toBeTruthy();
    expect(screen.getByTestId('notification-section-Today')).toBeTruthy();
    expect(screen.getByTestId('notification-section-Yesterday')).toBeTruthy();
    expect(screen.getByTestId('notification-centre-unread-count')).toBeTruthy();
    expect(screen.getByText('3 unread')).toBeTruthy();

    // Segmented pill tabs display counts cleanly.
    expect(screen.getByRole('tab', { name: 'All (4)' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Unread (3)' })).toBeTruthy();

    // Back action works cleanly.
    fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(onBack).toHaveBeenCalledTimes(1);

    // Tapping an unread notification marks it as read and removes the 8px unread dot.
    const firstUnread = notifications.find(item => !item.read)!;
    expect(
      screen.getByTestId(`notification-unread-dot-${firstUnread.id}`),
    ).toBeTruthy();

    fireEvent.press(screen.getByTestId(`notification-row-${firstUnread.id}`));
    expect(
      screen.queryByTestId(`notification-unread-dot-${firstUnread.id}`),
    ).toBeNull();
    expect(screen.getByText('2 unread')).toBeTruthy();
    expect(screen.getByTestId('notification-detail-already-read')).toBeTruthy();

    // Icon-only Mark all notifications as read marks remaining items read and disables cleanly.
    expect(screen.queryByText('Mark all read')).toBeNull();
    const markAllButton = screen.getByRole('button', {
      name: 'Mark all notifications as read',
    });
    fireEvent.press(markAllButton);
    expect(screen.getByText('All read')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Mark all notifications as read' })
        .props.accessibilityState.disabled,
    ).toBe(true);

    // Switching to Unread (0) tab when all read shows caught-up empty state.
    fireEvent.press(screen.getByRole('tab', { name: 'Unread (0)' }));
    expect(screen.getByTestId('notifications-empty-state')).toBeTruthy();
    expect(screen.getByText('You’re all caught up')).toBeTruthy();

    // Clearing all notifications shows full empty state.
    act(() => {
      useNotificationStore.getState().clearAllNotifications();
    });
    expect(screen.getByText('No notifications yet')).toBeTruthy();
  });

  test('supports Delete All confirmation modal (cancel keeps items, confirm empties list and resets badge)', () => {
    render(<NotificationCentreScreen />);

    const deleteAllButton = screen.getByRole('button', {
      name: 'Delete all notifications',
    });
    expect(deleteAllButton.props.accessibilityState.disabled).toBe(false);

    // Open Delete All modal and cancel -> notifications remain intact.
    fireEvent.press(deleteAllButton);
    expect(screen.getByTestId('delete-all-notifications-sheet')).toBeTruthy();
    expect(screen.getByText('Delete all notifications?')).toBeTruthy();

    fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(useNotificationStore.getState().notifications).toHaveLength(4);

    // Re-open Delete All modal and confirm -> clears all notifications & updates counts.
    fireEvent.press(deleteAllButton);
    fireEvent.press(
      screen.getByRole('button', { name: 'Confirm delete all notifications' }),
    );

    expect(useNotificationStore.getState().notifications).toHaveLength(0);
    expect(screen.getByText('All read')).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'All (0)' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Unread (0)' })).toBeTruthy();
    expect(screen.getByText('No notifications yet')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Delete all notifications' }).props
        .accessibilityState.disabled,
    ).toBe(true);
  });

  test('supports single-notification swipe-delete confirmation, cancel snap-back, and count updates', () => {
    const notifications = useNotificationStore.getState().notifications;
    const target = notifications[0]; // unread item

    render(<NotificationCentreScreen />);
    expect(screen.getByRole('tab', { name: 'All (4)' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Unread (3)' })).toBeTruthy();

    // Tapping the revealed swipe Delete button opens single-delete confirmation modal.
    fireEvent.press(screen.getByTestId(`notification-delete-action-${target.id}`));
    expect(screen.getByTestId('delete-notification-sheet')).toBeTruthy();
    expect(screen.getByText('Delete this notification?')).toBeTruthy();

    // Cancel keeps the notification and snaps row back.
    fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(useNotificationStore.getState().notifications).toHaveLength(4);

    // Confirm removes only that notification and updates All/Unread counts immediately.
    fireEvent.press(screen.getByTestId(`notification-delete-action-${target.id}`));
    fireEvent.press(
      screen.getByRole('button', { name: 'Confirm delete notification' }),
    );

    expect(useNotificationStore.getState().notifications).toHaveLength(3);
    expect(
      useNotificationStore
        .getState()
        .notifications.some(item => item.id === target.id),
    ).toBe(false);
    expect(screen.getByRole('tab', { name: 'All (3)' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Unread (2)' })).toBeTruthy();
    expect(screen.getByText('2 unread')).toBeTruthy();
  });

  test('NotificationRow triggers delete callback on right-to-left swipe past threshold and snaps back on cancel', () => {
    expect(resolveNotificationSwipeRelease(-SWIPE_CONFIRM_THRESHOLD)).toBe(
      'confirm-delete',
    );
    expect(resolveNotificationSwipeRelease(-SWIPE_OPEN_THRESHOLD)).toBe('open');
    expect(resolveNotificationSwipeRelease(-20)).toBe('close');

    let capturedConfig: PanResponderCallbacks | null = null;
    const realCreate = PanResponder.create.bind(PanResponder);
    jest.spyOn(PanResponder, 'create').mockImplementation(config => {
      capturedConfig = config;
      return realCreate(config);
    });

    const item = useNotificationStore.getState().notifications[0];
    const onPress = jest.fn();
    const onRequestDelete = jest.fn();

    const { rerender } = render(
      <NotificationRow
        notification={item}
        swipeResetToken={0}
        onPress={onPress}
        onRequestDelete={onRequestDelete}
      />,
    );

    expect(capturedConfig).not.toBeNull();
    const gesture = {
      stateID: 1,
      moveX: 180,
      moveY: 100,
      x0: 320,
      y0: 100,
      dx: -(SWIPE_CONFIRM_THRESHOLD + 12),
      dy: 2,
      vx: -0.6,
      vy: 0,
      numberActiveTouches: 1,
      _accountsForMovesUpTo: 1000,
    };

    const dummyEvent = {} as Parameters<
      NonNullable<PanResponderCallbacks['onPanResponderRelease']>
    >[0];

    act(() => {
      capturedConfig?.onPanResponderMove?.(dummyEvent, gesture);
      capturedConfig?.onPanResponderRelease?.(dummyEvent, gesture);
    });

    expect(onRequestDelete).toHaveBeenCalledWith(item);

    // Incrementing swipeResetToken (cancel snap-back) keeps row cleanly mounted without triggering delete again.
    rerender(
      <NotificationRow
        notification={item}
        swipeResetToken={1}
        onPress={onPress}
        onRequestDelete={onRequestDelete}
      />,
    );
    expect(onRequestDelete).toHaveBeenCalledTimes(1);
  });

  test('supports pull-to-refresh preserving locally-read flags and displays error retry on API failure', async () => {
    const incomingNotification: AppNotification = {
      id: 'notif-fresh-1',
      title: 'Gate B shift handover',
      body: 'Evening Site Lead shift is now active at SITE-1.',
      category: 'SYSTEM',
      siteId: APP_CONFIG.CURRENT_SITE_ID,
      timestamp: Date.now(),
      read: false,
    };

    const existingFirst = useNotificationStore.getState().notifications[0];
    useNotificationStore.getState().markAsRead(existingFirst.id);

    const getSpy = jest
      .spyOn(apiClient, 'get')
      .mockResolvedValueOnce({
        data: {
          notifications: [
            incomingNotification,
            { ...existingFirst, read: false },
          ],
          fetchedAt: Date.now(),
        } satisfies NotificationsApiResponse,
      })
      .mockRejectedValueOnce(new Error('Notifications endpoint offline'));

    mockWindow.width = 390;
    mockWindow.height = 844;
    render(<NotificationCentreScreen />);

    const list = screen.getByTestId('notification-centre-list');
    await act(async () => {
      await list.props.refreshControl.props.onRefresh();
    });

    await waitFor(() => {
      expect(screen.getByText('Gate B shift handover')).toBeTruthy();
    });
    expect(getSpy).toHaveBeenCalledWith('/notifications');
    // Locally-read item stays read after refresh merge.
    expect(
      useNotificationStore
        .getState()
        .notifications.find(n => n.id === existingFirst.id)?.read,
    ).toBe(true);

    // Failed pull-to-refresh shows inline error banner.
    await act(async () => {
      await screen
        .getByTestId('notification-centre-list')
        .props.refreshControl.props.onRefresh();
    });
    await waitFor(() => {
      expect(screen.getByText('Notifications endpoint offline')).toBeTruthy();
    });
  });

  test('fetches notifications directly from the mock API service', async () => {
    useNotificationStore.getState().clearAllNotifications();
    const refreshed = await refreshNotificationCentre();
    expect(refreshed.length).toBeGreaterThanOrEqual(4);
    expect(countUnreadNotifications(refreshed)).toBe(3);
  });
});
