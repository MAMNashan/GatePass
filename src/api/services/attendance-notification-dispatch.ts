import { getAttendanceTopic } from '../../constants/config';
import { VISITOR_SITES } from '../../constants/visitor-config';
import { useNotificationStore } from '../../store/use-notification-store';
import { AttendanceAction } from '../../types/gatepass';
import {
  AppNotification,
  AttendanceNotificationInput,
  DispatchAttendanceNotificationResult,
  LocalNotificationBannerHandler,
  SimulatedAttendancePushPayload,
} from '../../types/notification';
import {
  formatLocalTime,
  TimestampInput,
  toUtcIsoString,
} from '../../utils/date-time';

/** Window during which duplicate check-in/out dispatches for the same worker/action are suppressed. */
export const ATTENDANCE_NOTIFICATION_DEDUPE_MS = 2_000;

const MAX_RECENT_KEYS = 200;

let localBannerHandler: LocalNotificationBannerHandler | null = null;
const dispatchedEntryIds = new Set<string>();
const recentActionTimestamps = new Map<string, number>();

function resolveSiteDisplayName(siteId: string, explicitName?: string): string {
  const trimmedExplicit = explicitName?.trim();
  if (trimmedExplicit) {
    return trimmedExplicit;
  }
  const configured = VISITOR_SITES.find(
    site => site.id.toUpperCase() === siteId.trim().toUpperCase(),
  );
  return configured?.name ?? siteId;
}

/** Formats the canonical title and message for a Site Lead attendance notification. */
export function formatAttendanceNotificationContent(params: {
  action: AttendanceAction;
  siteId: string;
  siteName?: string;
  timestamp: TimestampInput;
  timeZone?: string;
}): { title: string; message: string; siteName: string } {
  const resolvedSiteName = resolveSiteDisplayName(
    params.siteId,
    params.siteName,
  );
  const utcIso = toUtcIsoString(params.timestamp) ?? '';
  const formattedTime = formatLocalTime(utcIso, params.timeZone);

  if (params.action === 'CHECK_IN') {
    return {
      title: 'Checked In',
      message: `You were checked in at ${resolvedSiteName} by Site Lead at ${formattedTime}.`,
      siteName: resolvedSiteName,
    };
  }

  return {
    title: 'Checked Out',
    message: `You were checked out from ${resolvedSiteName} by Site Lead at ${formattedTime}.`,
    siteName: resolvedSiteName,
  };
}

/**
 * Registers an optional foreground local-notification banner handler.
 * Returns an unsubscribe function.
 */
export function registerLocalNotificationHandler(
  handler: LocalNotificationBannerHandler | null,
): () => void {
  localBannerHandler = handler;
  return () => {
    if (localBannerHandler === handler) {
      localBannerHandler = null;
    }
  };
}

/**
 * Builds an FCM-compatible push payload preview for attendance notifications
 * without colliding with evacuation (`type: 'EVACUATION'`) push routing.
 */
export function buildSimulatedAttendancePushPayload(
  notification: AppNotification,
): SimulatedAttendancePushPayload {
  const workerId = notification.workerId ?? 'UNKNOWN';
  const action: AttendanceAction = notification.action ?? 'CHECK_IN';
  const siteName = notification.siteName ?? notification.siteId;

  return {
    channel: 'fcm-attendance-preview',
    toTopic: getAttendanceTopic(workerId),
    notification: {
      title: notification.title,
      body: notification.message ?? notification.body,
    },
    data: {
      type: 'ATTENDANCE_UPDATE',
      notificationId: notification.id,
      workerId,
      action,
      siteId: notification.siteId,
      siteName,
      timestamp: String(notification.timestamp),
    },
  };
}

/**
 * Emits a prototype-friendly simulated push payload (ready to swap for a real
 * backend FCM endpoint) and triggers the foreground local banner preview.
 */
export function emitSimulatedLocalAttendancePush(
  notification: AppNotification,
): SimulatedAttendancePushPayload {
  const pushPayload = buildSimulatedAttendancePushPayload(notification);

  if (__DEV__) {
    console.debug(
      '[NotificationDispatch][attendance-push]',
      JSON.stringify(pushPayload),
    );
  }

  useNotificationStore.getState().setForegroundBanner(notification);

  if (localBannerHandler) {
    try {
      localBannerHandler(notification, pushPayload);
    } catch {
      // Never block gate operations if a foreground preview handler fails.
    }
  }

  return pushPayload;
}

function pruneDedupeCaches(now: number): void {
  if (recentActionTimestamps.size > MAX_RECENT_KEYS) {
    for (const [key, recordedAt] of recentActionTimestamps.entries()) {
      if (now - recordedAt > ATTENDANCE_NOTIFICATION_DEDUPE_MS) {
        recentActionTimestamps.delete(key);
      }
    }
  }
  if (dispatchedEntryIds.size > MAX_RECENT_KEYS) {
    dispatchedEntryIds.clear();
  }
}

/**
 * Dispatches an unread worker notification into `useNotificationStore` and
 * triggers a local foreground push preview whenever a Manager / Site Lead
 * checks a worker in or out. Deduplicates rapid double-taps automatically.
 */
export function dispatchAttendanceNotification(
  input: AttendanceNotificationInput,
): DispatchAttendanceNotificationResult {
  const timestamp = input.timestamp ?? Date.now();
  const normalizedWorkerId = input.workerId.trim();
  const normalizedSiteId = input.siteId.trim();

  if (input.entryId && dispatchedEntryIds.has(input.entryId)) {
    return {
      dispatched: false,
      deduplicated: true,
      notification: null,
      pushPayload: null,
    };
  }

  const dedupeKey = `${normalizedWorkerId.toUpperCase()}:${
    input.action
  }:${normalizedSiteId.toUpperCase()}`;
  const lastDispatchedAt = recentActionTimestamps.get(dedupeKey);
  if (
    lastDispatchedAt !== undefined &&
    Math.abs(timestamp - lastDispatchedAt) < ATTENDANCE_NOTIFICATION_DEDUPE_MS
  ) {
    return {
      dispatched: false,
      deduplicated: true,
      notification: null,
      pushPayload: null,
    };
  }

  pruneDedupeCaches(timestamp);
  recentActionTimestamps.set(dedupeKey, timestamp);
  if (input.entryId) {
    dispatchedEntryIds.add(input.entryId);
  }

  const { title, message, siteName } = formatAttendanceNotificationContent({
    action: input.action,
    siteId: normalizedSiteId,
    siteName: input.siteName,
    timestamp,
  });

  const notification: AppNotification = {
    id:
      input.id ??
      (input.entryId
        ? `notif-att-${input.entryId}`
        : `notif-att-${normalizedWorkerId}-${input.action}-${timestamp}`),
    workerId: normalizedWorkerId,
    title,
    body: message,
    message,
    category: 'ATTENDANCE',
    action: input.action,
    siteId: normalizedSiteId,
    siteName,
    timestamp,
    read: false,
  };

  useNotificationStore.getState().recordAttendanceNotification(notification);
  const pushPayload = emitSimulatedLocalAttendancePush(notification);

  return {
    dispatched: true,
    deduplicated: false,
    notification,
    pushPayload,
  };
}

/** Resets in-memory deduplication caches and registered handler for tests. */
export function resetAttendanceNotificationDedupeForTests(): void {
  dispatchedEntryIds.clear();
  recentActionTimestamps.clear();
  localBannerHandler = null;
}
