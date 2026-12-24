import { NativeModules } from 'react-native';
import {
  ReceiveAlarmOutcome,
  useAlarmStore,
} from '../../store/use-alarm-store';
import { RawEvacuationPayload } from '../../types/gatepass';

export type PushDeliveryState = 'foreground' | 'background' | 'killed';

export interface PushNotificationContent {
  title?: string;
  body?: string;
}

export interface PushRemoteMessage {
  messageId?: string;
  sentTime?: number | string;
  notification?: PushNotificationContent;
  data?: Record<string, unknown>;
}

export type UnsubscribePushListener = () => void;

/**
 * Narrow, strictly typed messaging contract compatible with
 * `@react-native-firebase/messaging` without requiring native Firebase configs
 * (`GoogleService-Info.plist` / `google-services.json`) at build or test time.
 */
export interface PushMessagingClient {
  onMessage: (
    listener: (message: PushRemoteMessage) => void,
  ) => UnsubscribePushListener;
  onNotificationOpenedApp: (
    listener: (message: PushRemoteMessage) => void,
  ) => UnsubscribePushListener;
  getInitialNotification: () => Promise<PushRemoteMessage | null>;
  setBackgroundMessageHandler?: (
    handler: (message: PushRemoteMessage) => Promise<void>,
  ) => void;
  requestPermission?: () => Promise<number>;
  registerDeviceForRemoteMessages?: () => Promise<void>;
  getToken?: () => Promise<string>;
  onTokenRefresh?: (
    listener: (token: string) => void,
  ) => UnsubscribePushListener;
}

export interface PushAlarmHandleResult {
  handled: boolean;
  deferred?: boolean;
  source: PushDeliveryState;
  alarmId?: string;
  outcome?: ReceiveAlarmOutcome;
}

export interface PushLifecycleOptions {
  /** Optional explicit client override (used for DI or unit tests). */
  client?: PushMessagingClient | null;
  /**
   * Optional readiness gate (e.g. wait until auth + Zustand alarm hydration
   * settle on cold start). While this returns `false`, valid incoming push
   * alarms are buffered and delivered via `flushPendingPushNotifications`.
   */
  isReady?: () => boolean;
  /** Optional alarm receiver override (defaults to `useAlarmStore.getState().receiveAlarm`). */
  onAlarmPayload?: (
    payload: RawEvacuationPayload,
    receivedAt?: number,
  ) => ReceiveAlarmOutcome;
  /** Optional notification callback invoked after routing a push alarm. */
  onHandled?: (result: PushAlarmHandleResult) => void;
  /** Whether to fetch and print the FCM device token in `__DEV__` (default `true`). */
  logDevToken?: boolean;
}

interface PendingPushAlarm {
  payload: RawEvacuationPayload;
  alarmId: string;
  source: PushDeliveryState;
  receivedAt: number;
}

let registeredClientOverride: PushMessagingClient | null = null;
let didLogUnavailableInDev = false;
let pendingPushAlarms: PendingPushAlarm[] = [];
let lastKnownFcmToken: string | null = null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readOptionalNonEmptyString(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return undefined;
}

function parseOptionalNumericField(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      return undefined;
    }
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return undefined;
}

function extractEmbeddedPayload(
  rawData: Record<string, unknown>,
): Record<string, unknown> | null {
  const rawPayload = rawData.payload;
  if (isRecord(rawPayload)) {
    return rawPayload;
  }
  if (typeof rawPayload !== 'string' || rawPayload.trim().length === 0) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(rawPayload);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Parses a foreground, background, or killed-state remote push notification
 * into a normalized `RawEvacuationPayload` compatible with `useAlarmStore`.
 * Returns `null` for non-evacuation notifications or invalid payloads.
 */
export function parsePushAlarmPayload(
  remoteMessage: PushRemoteMessage | null | undefined,
): RawEvacuationPayload | null {
  if (!remoteMessage || typeof remoteMessage !== 'object') {
    return null;
  }

  const data = isRecord(remoteMessage.data) ? remoteMessage.data : {};
  const embedded = extractEmbeddedPayload(data);
  const merged: Record<string, unknown> = embedded
    ? { ...embedded, ...data }
    : data;

  const explicitType = readOptionalNonEmptyString(merged.type)?.toUpperCase();
  if (
    explicitType &&
    explicitType !== 'EVACUATION' &&
    explicitType !== 'EVACUATION_ALARM' &&
    explicitType !== 'EMERGENCY'
  ) {
    return null;
  }

  const alarmId =
    readOptionalNonEmptyString(merged.alarmId) ??
    readOptionalNonEmptyString(merged.alarm_id) ??
    readOptionalNonEmptyString(merged.evacuationId) ??
    readOptionalNonEmptyString(merged.evacuation_id);
  if (!alarmId) {
    return null;
  }

  const message =
    readOptionalNonEmptyString(merged.message) ??
    readOptionalNonEmptyString(remoteMessage.notification?.body) ??
    readOptionalNonEmptyString(remoteMessage.notification?.title);

  const sequence = parseOptionalNumericField(merged.sequence);
  const issuedAt =
    parseOptionalNumericField(merged.issuedAt) ??
    parseOptionalNumericField(merged.issued_at) ??
    parseOptionalNumericField(remoteMessage.sentTime);
  const rawStatus = readOptionalNonEmptyString(merged.status)?.toUpperCase();
  const status = rawStatus === 'CLEARED' ? 'CLEARED' : 'ACTIVE';
  const triggeredBy =
    readOptionalNonEmptyString(merged.triggeredBy) ??
    readOptionalNonEmptyString(merged.triggered_by);

  return {
    alarmId,
    ...(message !== undefined ? { message } : {}),
    ...(sequence !== undefined ? { sequence } : {}),
    ...(issuedAt !== undefined ? { issuedAt } : {}),
    status,
    ...(triggeredBy !== undefined ? { triggeredBy } : {}),
  };
}

function deliverParsedPushAlarm(
  payload: RawEvacuationPayload,
  alarmId: string,
  source: PushDeliveryState,
  receivedAt: number,
  onAlarmPayload?: (
    alarmPayload: RawEvacuationPayload,
    at?: number,
  ) => ReceiveAlarmOutcome,
): PushAlarmHandleResult {
  const receive =
    onAlarmPayload ??
    ((alarmPayload: RawEvacuationPayload, at?: number) =>
      useAlarmStore.getState().receiveAlarm(alarmPayload, at));

  const outcome = receive(payload, receivedAt);

  if (__DEV__) {
    console.log(`[Push][${source}] alarmId=${alarmId} outcome=${outcome}`);
  }

  return {
    handled:
      outcome === 'activated' || outcome === 'queued' || outcome === 'cleared',
    source,
    alarmId,
    outcome,
  };
}

function queuePendingPushAlarm(entry: PendingPushAlarm): void {
  const alreadyQueued = pendingPushAlarms.some(
    item =>
      item.alarmId === entry.alarmId &&
      item.payload.status === entry.payload.status,
  );
  if (alreadyQueued) {
    return;
  }
  pendingPushAlarms = [...pendingPushAlarms, entry];
}

/**
 * Routes a push notification through `useAlarmStore.receiveAlarm`, ensuring
 * alarms already received via MQTT or a prior push are deduplicated against
 * `seenAlarmIds`.
 */
export function handleIncomingPushNotification(
  remoteMessage: PushRemoteMessage | null | undefined,
  source: PushDeliveryState,
  onAlarmPayload?: (
    payload: RawEvacuationPayload,
    receivedAt?: number,
  ) => ReceiveAlarmOutcome,
): PushAlarmHandleResult {
  const payload = parsePushAlarmPayload(remoteMessage);
  if (!payload || typeof payload.alarmId !== 'string') {
    return { handled: false, source };
  }

  return deliverParsedPushAlarm(
    payload,
    payload.alarmId,
    source,
    Date.now(),
    onAlarmPayload,
  );
}

/**
 * Delivers any push alarm notifications buffered while cold-start auth or
 * store hydration was still in progress. Safe to call repeatedly.
 */
export function flushPendingPushNotifications(
  options: Pick<PushLifecycleOptions, 'onAlarmPayload' | 'onHandled'> = {},
): PushAlarmHandleResult[] {
  if (pendingPushAlarms.length === 0) {
    return [];
  }

  const queued = pendingPushAlarms;
  pendingPushAlarms = [];

  const results: PushAlarmHandleResult[] = [];
  for (const item of queued) {
    const result = deliverParsedPushAlarm(
      item.payload,
      item.alarmId,
      item.source,
      item.receivedAt,
      options.onAlarmPayload,
    );
    options.onHandled?.(result);
    results.push(result);
  }
  return results;
}

export function getPendingPushNotificationCount(): number {
  return pendingPushAlarms.length;
}

export function getLastKnownFcmToken(): string | null {
  return lastKnownFcmToken;
}

/**
 * Fetches and prints the current FCM device registration token in `__DEV__` so
 * QA can paste it into Firebase Console -> Messaging -> "Send test message".
 * Safe no-op returning `null` when native Firebase messaging is unavailable.
 */
export async function fetchAndLogDevFcmToken(
  client?: PushMessagingClient | null,
): Promise<string | null> {
  const resolvedClient =
    client !== undefined ? client : resolveNativePushClient();

  if (!resolvedClient || typeof resolvedClient.getToken !== 'function') {
    if (__DEV__) {
      console.log(
        '[Push][FCM] Native Firebase messaging unavailable; add @react-native-firebase/app & messaging + GoogleService-Info.plist / google-services.json to fetch an FCM token.',
      );
    }
    return null;
  }

  try {
    if (typeof resolvedClient.requestPermission === 'function') {
      await resolvedClient.requestPermission();
    }
    if (typeof resolvedClient.registerDeviceForRemoteMessages === 'function') {
      await resolvedClient.registerDeviceForRemoteMessages();
    }

    const rawToken = await resolvedClient.getToken();
    const token = typeof rawToken === 'string' ? rawToken.trim() : '';
    if (!token) {
      return null;
    }

    lastKnownFcmToken = token;
    if (__DEV__) {
      console.log(
        `[Push][FCM] Device token (copy for Firebase Console -> Send test message): ${token}`,
      );
    }
    return token;
  } catch (error) {
    if (__DEV__) {
      console.warn(
        '[Push][FCM] Unable to fetch FCM device token:',
        error instanceof Error ? error.message : error,
      );
    }
    return null;
  }
}

/**
 * Checks whether native Firebase Messaging is linked and configured.
 * Safely returns `null` when native Firebase configs are not present yet so
 * app runtime and tests never throw.
 */
export function resolveNativePushClient(): PushMessagingClient | null {
  if (registeredClientOverride) {
    return registeredClientOverride;
  }

  const modules = NativeModules as Record<string, unknown> | undefined;
  const hasNativeFirebaseMessaging = Boolean(
    modules?.RNFBMessagingModule && modules?.RNFBAppModule,
  );
  if (!hasNativeFirebaseMessaging) {
    return null;
  }

  // Native module bridge adapter is intentionally registered via
  // `registerPushMessagingClient` once `@react-native-firebase/messaging`
  // and native GoogleService-Info.plist / google-services.json are added.
  return null;
}

export function registerPushMessagingClient(
  client: PushMessagingClient | null,
): void {
  registeredClientOverride = client;
}

/**
 * Attaches foreground (`onMessage`), background-open (`onNotificationOpenedApp`),
 * and killed-state (`getInitialNotification`) lifecycle hooks.
 * Returns a cleanup function that unsubscribes all listeners.
 */
export function initializePushNotifications(
  options: PushLifecycleOptions = {},
): UnsubscribePushListener {
  const client =
    options.client !== undefined ? options.client : resolveNativePushClient();

  if (!client) {
    if (__DEV__ && !didLogUnavailableInDev) {
      didLogUnavailableInDev = true;
      console.log(
        '[Push] Native Firebase messaging unavailable; skipping push listener registration.',
      );
    }
    return () => undefined;
  }

  let disposed = false;

  const dispatch = (
    message: PushRemoteMessage | null | undefined,
    source: PushDeliveryState,
  ) => {
    if (disposed || !message) {
      return;
    }

    const payload = parsePushAlarmPayload(message);
    if (!payload || typeof payload.alarmId !== 'string') {
      options.onHandled?.({ handled: false, source });
      return;
    }

    if (options.isReady && !options.isReady()) {
      queuePendingPushAlarm({
        payload,
        alarmId: payload.alarmId,
        source,
        receivedAt: Date.now(),
      });
      if (__DEV__) {
        console.log(
          `[Push][${source}] deferred alarmId=${payload.alarmId} until app/auth hydration completes`,
        );
      }
      options.onHandled?.({
        handled: false,
        deferred: true,
        source,
        alarmId: payload.alarmId,
      });
      return;
    }

    const result = deliverParsedPushAlarm(
      payload,
      payload.alarmId,
      source,
      Date.now(),
      options.onAlarmPayload,
    );
    options.onHandled?.(result);
  };

  const unsubscribeForeground = client.onMessage(message => {
    dispatch(message, 'foreground');
  });

  const unsubscribeBackgroundOpen = client.onNotificationOpenedApp(message => {
    dispatch(message, 'background');
  });

  const unsubscribeTokenRefresh =
    typeof client.onTokenRefresh === 'function'
      ? client.onTokenRefresh(token => {
          if (disposed) {
            return;
          }
          const trimmed = token.trim();
          if (trimmed.length > 0) {
            lastKnownFcmToken = trimmed;
            if (__DEV__) {
              console.log(`[Push][FCM] Refreshed device token: ${trimmed}`);
            }
          }
        })
      : () => undefined;

  if (__DEV__ && options.logDevToken !== false) {
    fetchAndLogDevFcmToken(client).catch(() => null);
  }

  client
    .getInitialNotification()
    .then(initialMessage => {
      if (initialMessage) {
        dispatch(initialMessage, 'killed');
      }
    })
    .catch(error => {
      if (__DEV__) {
        console.warn(
          '[Push][killed] Unable to inspect initial notification:',
          error instanceof Error ? error.message : error,
        );
      }
    });

  return () => {
    disposed = true;
    unsubscribeForeground();
    unsubscribeBackgroundOpen();
    unsubscribeTokenRefresh();
  };
}

/**
 * Registers a headless background message handler when a native push client
 * supports `setBackgroundMessageHandler`. Safe no-op if unavailable.
 */
export function registerBackgroundPushHandler(
  client: PushMessagingClient | null = resolveNativePushClient(),
): boolean {
  if (!client?.setBackgroundMessageHandler) {
    return false;
  }

  client.setBackgroundMessageHandler(async remoteMessage => {
    handleIncomingPushNotification(remoteMessage, 'background');
  });
  return true;
}

export function resetPushNotificationServiceForTests(): void {
  registeredClientOverride = null;
  didLogUnavailableInDev = false;
  pendingPushAlarms = [];
  lastKnownFcmToken = null;
}
