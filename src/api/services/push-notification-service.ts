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
  sentTime?: number;
  notification?: PushNotificationContent;
  data?: Record<string, string | number | boolean | undefined>;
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
}

export interface PushAlarmHandleResult {
  handled: boolean;
  source: PushDeliveryState;
  alarmId?: string;
  outcome?: ReceiveAlarmOutcome;
}

export interface PushLifecycleOptions {
  /** Optional explicit client override (used for DI or unit tests). */
  client?: PushMessagingClient | null;
  /** Optional alarm receiver override (defaults to `useAlarmStore.getState().receiveAlarm`). */
  onAlarmPayload?: (
    payload: RawEvacuationPayload,
    receivedAt?: number,
  ) => ReceiveAlarmOutcome;
  /** Optional notification callback invoked after routing a push alarm. */
  onHandled?: (result: PushAlarmHandleResult) => void;
}

let registeredClientOverride: PushMessagingClient | null = null;
let didLogUnavailableInDev = false;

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
    readOptionalNonEmptyString(merged.evacuationId);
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
    parseOptionalNumericField(remoteMessage.sentTime);
  const rawStatus = readOptionalNonEmptyString(merged.status)?.toUpperCase();
  const status = rawStatus === 'CLEARED' ? 'CLEARED' : 'ACTIVE';
  const triggeredBy = readOptionalNonEmptyString(merged.triggeredBy);

  return {
    alarmId,
    ...(message !== undefined ? { message } : {}),
    ...(sequence !== undefined ? { sequence } : {}),
    ...(issuedAt !== undefined ? { issuedAt } : {}),
    status,
    ...(triggeredBy !== undefined ? { triggeredBy } : {}),
  };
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

  const receive =
    onAlarmPayload ??
    ((alarmPayload: RawEvacuationPayload, receivedAt?: number) =>
      useAlarmStore.getState().receiveAlarm(alarmPayload, receivedAt));

  const outcome = receive(payload, Date.now());

  if (__DEV__) {
    console.log(
      `[Push][${source}] alarmId=${payload.alarmId} outcome=${outcome}`,
    );
  }

  return {
    handled:
      outcome === 'activated' || outcome === 'queued' || outcome === 'cleared',
    source,
    alarmId: payload.alarmId,
    outcome,
  };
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
    const result = handleIncomingPushNotification(
      message,
      source,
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
}
