import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { apiClient } from '../src/api/mocks/mock-api';
import {
  ATTENDANCE_NOTIFICATION_DEDUPE_MS,
  countUnreadNotifications,
  dispatchAttendanceNotification,
  registerLocalNotificationHandler,
  resetAttendanceNotificationDedupeForTests,
} from '../src/api/services/notification-centre-service';
import { executeSiteLeadTransition } from '../src/api/services/site-lead-attendance-service';
import { LocalNotificationBanner } from '../src/components/local-notification-banner';
import { NotificationBellButton } from '../src/components/notification-bell-button';
import { APP_CONFIG, getAttendanceTopic } from '../src/constants/config';
import { useGateStore } from '../src/store/use-gate-store';
import { useNotificationStore } from '../src/store/use-notification-store';
import { useSiteLeadStore } from '../src/store/use-site-lead-store';
import {
  AppNotification,
  SimulatedAttendancePushPayload,
} from '../src/types/notification';
import { SiteLeadWorkerCandidate } from '../src/types/site-lead';
import { formatTime } from '../src/utils/date-formatter';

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

jest.mock('../src/api/services/attendance-sync-service', () => ({
  shareAttendanceEntry: jest.fn(async () => undefined),
}));

describe('attendance check-in/out notification dispatch', () => {
  beforeEach(() => {
    resetAttendanceNotificationDedupeForTests();
    useNotificationStore.getState().resetNotifications();
    useSiteLeadStore.getState().resetSiteLeadQueue();
    useGateStore.setState({
      attendanceByWorker: {},
      activityLog: [],
      usedPasses: {},
      hasHydrated: true,
      storageError: null,
    });
  });

  afterEach(() => {
    resetAttendanceNotificationDedupeForTests();
    jest.restoreAllMocks();
  });

  test('recordExplicitAttendance creates unread "Checked In" and "Checked Out" notifications and increments unread count', () => {
    const initialUnread = countUnreadNotifications(
      useNotificationStore.getState().notifications,
    );
    const checkInTime = new Date(2026, 11, 31, 9, 15, 0).getTime();
    const checkOutTime = new Date(2026, 11, 31, 17, 45, 0).getTime();

    useGateStore.getState().recordExplicitAttendance({
      workerId: 'W001',
      workerName: 'Alex Perera',
      siteId: APP_CONFIG.CURRENT_SITE_ID,
      action: 'CHECK_IN',
      now: checkInTime,
    });

    const afterCheckIn = useNotificationStore.getState().notifications;
    expect(countUnreadNotifications(afterCheckIn)).toBe(initialUnread + 1);
    expect(afterCheckIn[0]).toMatchObject({
      workerId: 'W001',
      title: 'Checked In',
      message: `You were checked in at Central Operations Campus by Site Lead at ${formatTime(
        checkInTime,
      )}.`,
      body: `You were checked in at Central Operations Campus by Site Lead at ${formatTime(
        checkInTime,
      )}.`,
      action: 'CHECK_IN',
      siteId: APP_CONFIG.CURRENT_SITE_ID,
      timestamp: checkInTime,
      read: false,
    });

    useGateStore.getState().recordExplicitAttendance({
      workerId: 'W001',
      workerName: 'Alex Perera',
      siteId: APP_CONFIG.CURRENT_SITE_ID,
      action: 'CHECK_OUT',
      now: checkOutTime,
    });

    const afterCheckOut = useNotificationStore.getState().notifications;
    expect(countUnreadNotifications(afterCheckOut)).toBe(initialUnread + 2);
    expect(afterCheckOut[0]).toMatchObject({
      workerId: 'W001',
      title: 'Checked Out',
      message: `You were checked out from Central Operations Campus by Site Lead at ${formatTime(
        checkOutTime,
      )}.`,
      body: `You were checked out from Central Operations Campus by Site Lead at ${formatTime(
        checkOutTime,
      )}.`,
      action: 'CHECK_OUT',
      siteId: APP_CONFIG.CURRENT_SITE_ID,
      timestamp: checkOutTime,
      read: false,
    });
  });

  test('deduplicates rapid double-taps for the same worker/action while allowing subsequent events after the window', () => {
    useNotificationStore.getState().clearAllNotifications();
    const baseTime = new Date(2026, 11, 31, 10, 0, 0).getTime();

    const first = dispatchAttendanceNotification({
      entryId: 'entry-a',
      workerId: 'W002',
      action: 'CHECK_IN',
      siteId: APP_CONFIG.CURRENT_SITE_ID,
      timestamp: baseTime,
    });
    expect(first.dispatched).toBe(true);
    expect(first.deduplicated).toBe(false);

    // Same entryId -> suppressed.
    const sameEntry = dispatchAttendanceNotification({
      entryId: 'entry-a',
      workerId: 'W002',
      action: 'CHECK_IN',
      siteId: APP_CONFIG.CURRENT_SITE_ID,
      timestamp: baseTime + 5_000,
    });
    expect(sameEntry.dispatched).toBe(false);
    expect(sameEntry.deduplicated).toBe(true);

    // Rapid double-tap within dedupe window -> suppressed.
    const rapidTap = dispatchAttendanceNotification({
      entryId: 'entry-b',
      workerId: 'W002',
      action: 'CHECK_IN',
      siteId: APP_CONFIG.CURRENT_SITE_ID,
      timestamp: baseTime + ATTENDANCE_NOTIFICATION_DEDUPE_MS - 100,
    });
    expect(rapidTap.dispatched).toBe(false);
    expect(rapidTap.deduplicated).toBe(true);
    expect(useNotificationStore.getState().notifications).toHaveLength(1);

    // After window elapses -> dispatches cleanly.
    const laterTap = dispatchAttendanceNotification({
      entryId: 'entry-c',
      workerId: 'W002',
      action: 'CHECK_IN',
      siteId: APP_CONFIG.CURRENT_SITE_ID,
      timestamp: baseTime + ATTENDANCE_NOTIFICATION_DEDUPE_MS + 500,
    });
    expect(laterTap.dispatched).toBe(true);
    expect(useNotificationStore.getState().notifications).toHaveLength(2);
  });

  test('Site Lead transition emits an FCM-compatible push preview and invokes the local banner handler', async () => {
    jest.spyOn(apiClient, 'post').mockResolvedValueOnce({
      data: {
        entryId: 'entry-site-lead',
        workerId: 'W004',
        action: 'CHECK_IN',
        gateId: 'MAIN-GATE',
        recordedAt: 1_798_700_000_000,
        status: 'RECORDED',
      },
    });

    const received: Array<{
      notification: AppNotification;
      payload: SimulatedAttendancePushPayload;
    }> = [];
    const unsubscribe = registerLocalNotificationHandler(
      (notification, payload) => {
        received.push({ notification, payload });
      },
    );

    const worker: SiteLeadWorkerCandidate = {
      workerId: 'W004',
      badgeId: 'BADGE-W004',
      name: 'Priya Nair',
      role: 'Structural Technician',
      siteId: APP_CONFIG.CURRENT_SITE_ID,
      attendanceStatus: 'UNKNOWN',
      lastEventAt: null,
    };

    const result = await executeSiteLeadTransition({
      worker,
      action: 'CHECK_IN',
      isOnline: true,
      now: 1_798_700_000_000,
    });
    unsubscribe();

    expect(result.status).toBe('recorded');
    expect(received).toHaveLength(1);
    expect(received[0].payload).toMatchObject({
      channel: 'fcm-attendance-preview',
      toTopic: getAttendanceTopic('W004'),
      notification: {
        title: 'Checked In',
      },
      data: {
        type: 'ATTENDANCE_UPDATE',
        workerId: 'W004',
        action: 'CHECK_IN',
        siteId: APP_CONFIG.CURRENT_SITE_ID,
      },
    });
    expect(useNotificationStore.getState().foregroundBanner?.title).toBe(
      'Checked In',
    );
  });

  test('updates NotificationBellButton unread badge and renders LocalNotificationBanner preview', () => {
    useNotificationStore.getState().clearAllNotifications();
    const now = new Date(2026, 11, 31, 11, 30, 0).getTime();

    useGateStore.getState().recordExplicitAttendance({
      workerId: 'W005',
      workerName: 'Daniel Chen',
      siteId: APP_CONFIG.CURRENT_SITE_ID,
      action: 'CHECK_IN',
      now,
    });

    const unreadCount = countUnreadNotifications(
      useNotificationStore.getState().notifications,
    );
    const bannerNotification = useNotificationStore.getState().foregroundBanner;
    expect(unreadCount).toBe(1);
    expect(bannerNotification).not.toBeNull();

    const onOpen = jest.fn();
    const onDismiss = jest.fn();
    render(
      <>
        <NotificationBellButton unreadCount={unreadCount} onPress={onOpen} />
        <LocalNotificationBanner
          notification={bannerNotification}
          onPress={onOpen}
          onDismiss={onDismiss}
        />
      </>,
    );

    expect(
      screen.getByTestId('notification-unread-badge').props.children.props
        .children,
    ).toBe('1');
    expect(screen.getByTestId('local-notification-banner')).toBeTruthy();
    expect(screen.getByText('Checked In')).toBeTruthy();

    fireEvent.press(
      screen.getByRole('button', { name: 'Dismiss notification banner' }),
    );
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
