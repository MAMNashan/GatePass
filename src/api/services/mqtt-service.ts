import AsyncStorage from '@react-native-async-storage/async-storage';
import { Buffer } from 'buffer';
import mqtt, { MqttClient } from 'mqtt';
import {
  APP_CONFIG,
  getAttendanceTopic,
  getPresenceTopic,
  getSafeConfirmedTopic,
  MQTT_TOPICS,
} from '../../constants/config';
import { EvacuationEndPayload, MarkSafeMethod } from '../../types/evacuation';
import {
  AttendancePayload,
  EvacuationPublishPayload,
  GateUnlockPayload,
  MarkSafePayload,
  MqttConnectionStatus,
  MqttIndicatorState,
  PresencePayload,
  RawAttendanceLog,
  RawAttendancePayload,
  RawEvacuationPayload,
  RawMarkSafePayload,
  RawSiteOccupancy,
  SafeConfirmation,
  SiteOccupancy,
} from '../../types/gatepass';

export interface MqttCallbacks {
  onStatusChange: (status: MqttConnectionStatus, error?: string | null) => void;
  onEvacuationMessage: (payload: RawEvacuationPayload) => void;
  onSafeMessage?: (payload: RawMarkSafePayload) => void;
  /** Optional stable seed (e.g. authenticated user ID) for deterministic clientId generation. */
  clientIdSeed?: string;
}

const MIN_RECONNECT_DELAY_MS = 250;
const SUBSCRIBED_TOPICS: readonly string[] = [MQTT_TOPICS.evacuation];

let clientInstance: MqttClient | null = null;
let connectInFlight: Promise<MqttClient | null> | null = null;
let currentCallbacks: MqttCallbacks | null = null;
const cachedClientIds = new Map<string, string>();
let activeClientId: string | null = null;
let connectionGeneration = 0;
let reconnectAttempt = 0;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let isManualDisconnect = false;
let isSubscribing = false;

export function getMqttIndicatorState(
  status: MqttConnectionStatus,
): MqttIndicatorState {
  if (status === 'connected') {
    return 'connected';
  }
  if (status === 'connecting' || status === 'reconnecting') {
    return 'reconnecting';
  }
  return 'offline';
}

export interface MarkSafeMetadata {
  alarmId?: string;
  name?: string;
  timestamp?: number;
  method?: MarkSafeMethod;
}

export function createMarkSafePayload(
  workerId: string,
  time: number = Date.now(),
  metadata?: MarkSafeMetadata,
): MarkSafePayload {
  const effectiveTime = metadata?.timestamp ?? time;
  const trimmedAlarmId = metadata?.alarmId?.trim();
  const trimmedName = metadata?.name?.trim();
  return {
    workerId,
    time: effectiveTime,
    ...(trimmedAlarmId ? { alarmId: trimmedAlarmId } : {}),
    ...(trimmedName ? { name: trimmedName } : {}),
    ...(metadata ? { timestamp: effectiveTime } : {}),
    ...(metadata?.method ? { method: metadata.method } : {}),
  };
}

export function createPresencePayload(
  clientId: string,
  status: PresencePayload['status'],
  reason: PresencePayload['reason'],
  timestamp: number = Date.now(),
): PresencePayload {
  return {
    clientId,
    status,
    reason,
    timestamp,
  };
}

/**
 * Bounded exponential backoff with symmetric jitter for fluctuating networks.
 * Attempt 1 starts near MQTT_RECONNECT_BASE_MS and doubles up to MQTT_RECONNECT_MAX_MS.
 */
export function computeReconnectDelayMs(
  attempt: number,
  randomValue: number = Math.random(),
): number {
  const safeAttempt = Math.max(1, Math.floor(attempt));
  const clampedRandom = Math.min(1, Math.max(0, randomValue));
  const exponential = Math.min(
    APP_CONFIG.MQTT_RECONNECT_BASE_MS * 2 ** (safeAttempt - 1),
    APP_CONFIG.MQTT_RECONNECT_MAX_MS,
  );
  const jitterOffset =
    (clampedRandom * 2 - 1) *
    exponential *
    APP_CONFIG.MQTT_RECONNECT_JITTER_RATIO;

  return Math.max(
    MIN_RECONNECT_DELAY_MS,
    Math.min(
      APP_CONFIG.MQTT_RECONNECT_MAX_MS,
      Math.round(exponential + jitterOffset),
    ),
  );
}

function sanitizeClientIdSeed(seed: string): string {
  const cleaned = seed
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/gu, '-');
  return cleaned.slice(0, 24) || 'device';
}

function getClientIdStorageKey(seed?: string): string {
  if (!seed) {
    return APP_CONFIG.MQTT_CLIENT_ID_STORAGE_KEY;
  }
  return `${APP_CONFIG.MQTT_CLIENT_ID_STORAGE_KEY}:${sanitizeClientIdSeed(
    seed,
  )}`;
}

function buildStableClientId(seed?: string): string {
  const suffix = seed
    ? sanitizeClientIdSeed(seed)
    : `${Date.now().toString(36)}-${Math.random().toString(16).slice(2, 8)}`;
  return `gatepass-${APP_CONFIG.MQTT_PROJECT_ID}-${suffix}`;
}

/**
 * Returns a stable persisted clientId so MQTT `clean: false` sessions survive
 * app restarts and reconnects while isolating distinct user accounts.
 */
export async function getOrCreateMqttClientId(seed?: string): Promise<string> {
  const storageKey = getClientIdStorageKey(seed);
  const cached = cachedClientIds.get(storageKey);
  if (cached) {
    return cached;
  }

  try {
    const stored = await AsyncStorage.getItem(storageKey);
    if (stored && stored.trim().length > 0) {
      const normalized = stored.trim();
      cachedClientIds.set(storageKey, normalized);
      return normalized;
    }
  } catch {
    // Fall back to generating a deterministic/in-memory ID if storage read fails.
  }

  const nextId = buildStableClientId(seed);
  cachedClientIds.set(storageKey, nextId);

  try {
    await AsyncStorage.setItem(storageKey, nextId);
  } catch {
    // Keep in-memory clientId if storage write fails.
  }

  return nextId;
}

/**
 * Maps a raw MQTT/WebSocket error to a short diagnostic hint so dev logs show
 * whether the failure is DNS, a refused port, LAN reachability or ATS.
 */
export function getMqttErrorHint(
  message: string,
  code?: string | number,
): string {
  const text = `${String(code ?? '')} ${message}`.toLowerCase();
  if (
    /enotfound|eai_again|getaddrinfo|could not be found|unknown host/u.test(
      text,
    )
  ) {
    return 'DNS: broker host could not be resolved';
  }
  if (/econnrefused|refused/u.test(text)) {
    return 'Connection refused: nothing listening on the broker port (is HiveMQ running with -p 8000:8000?)';
  }
  if (/app transport security|-1022|cleartext/u.test(text)) {
    return 'Blocked by iOS ATS / Android cleartext policy for ws://';
  }
  if (
    /timed out|timeout|etimedout|ehostunreach|enetunreach|unreachable/u.test(
      text,
    )
  ) {
    return 'Unreachable: check LAN_HOST, same Wi-Fi, macOS firewall and iOS Local Network permission';
  }
  if (/not authorized|bad user name|unauthorized/u.test(text)) {
    return 'Broker rejected the client (authorization)';
  }
  return 'Unrecognized error: check HiveMQ logs';
}

/** Masks any `user:pass@` userinfo so credentials never reach logs. */
function redactCredentials(text: string): string {
  return text.replace(/\/\/[^/@\s]+@/gu, '//***@');
}

function clearReconnectTimer(): void {
  if (reconnectTimer !== null) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

function scheduleReconnect(): void {
  if (isManualDisconnect || !clientInstance || reconnectTimer !== null) {
    return;
  }

  reconnectAttempt += 1;
  const delayMs = computeReconnectDelayMs(reconnectAttempt);
  const targetClient = clientInstance;

  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    if (
      isManualDisconnect ||
      clientInstance !== targetClient ||
      targetClient.connected
    ) {
      return;
    }

    currentCallbacks?.onStatusChange('reconnecting', null);
    targetClient.reconnect();
  }, delayMs);
}

function getSubscribedTopics(): readonly string[] {
  if (currentCallbacks?.onSafeMessage) {
    return [MQTT_TOPICS.evacuation, MQTT_TOPICS.safe];
  }
  return SUBSCRIBED_TOPICS;
}

export function subscribeToEvacuation(
  client: MqttClient | null = clientInstance,
): void {
  if (!client || !client.connected || isSubscribing) {
    return;
  }

  const topics = getSubscribedTopics();
  isSubscribing = true;
  let pending = topics.length;

  topics.forEach(topic => {
    client.subscribe(topic, { qos: 1 }, err => {
      pending -= 1;
      if (pending <= 0) {
        isSubscribing = false;
      }
      if (err) {
        currentCallbacks?.onStatusChange(
          'error',
          `Subscription failed: ${err.message}`,
        );
      }
    });
  });
}

type DataTopicHandler = (payload: object) => void;

/** Non-alarm topics this phone follows, such as its own gate scans. */
const dataTopicHandlers = new Map<string, DataTopicHandler>();

/** Scanned IDs are untrusted, so keep MQTT wildcards and separators out. */
export function isAttendanceWorkerId(workerId: string): boolean {
  return /^[\w-]{1,64}$/u.test(workerId);
}

/**
 * Best effort: a failure here must not change the alarm connection status.
 * Runs again on every reconnect.
 */
function subscribeDataTopics(
  client: MqttClient | null,
  topics: Iterable<string> = dataTopicHandlers.keys(),
): void {
  if (!client?.connected) {
    return;
  }
  for (const topic of topics) {
    client.subscribe(topic, { qos: 1 }, () => undefined);
  }
}

function followDataTopic(topic: string, handler: DataTopicHandler): () => void {
  dataTopicHandlers.set(topic, handler);
  subscribeDataTopics(clientInstance, [topic]);
  return () => {
    if (dataTopicHandlers.get(topic) === handler) {
      dataTopicHandlers.delete(topic);
    }
  };
}

/** Receives one worker's scans. Returns a function that stops listening. */
export function subscribeToAttendance(
  workerId: string,
  onEntry: (payload: RawAttendancePayload) => void,
): () => void {
  if (!isAttendanceWorkerId(workerId)) {
    return () => undefined;
  }
  return followDataTopic(getAttendanceTopic(workerId), onEntry);
}

/** Receives a manager's safe check-ins of one worker. */
export function subscribeToSafeConfirmation(
  workerId: string,
  onConfirmation: (payload: RawMarkSafePayload) => void,
): () => void {
  if (!isAttendanceWorkerId(workerId)) {
    return () => undefined;
  }
  return followDataTopic(getSafeConfirmedTopic(workerId), onConfirmation);
}

/** Receives site-wide totals. Returns a function that stops listening. */
export function subscribeToSiteOccupancy(
  onOccupancy: (payload: RawSiteOccupancy) => void,
): () => void {
  return followDataTopic(MQTT_TOPICS.occupancy, onOccupancy);
}

/** Every worker's scans, live. Manager phones only. */
export function subscribeToAttendanceFeed(
  onEntry: (payload: RawAttendancePayload) => void,
): () => void {
  return followDataTopic(MQTT_TOPICS.attendanceFeed, onEntry);
}

/** The retained scan log. Manager phones only. */
export function subscribeToAttendanceLog(
  onLog: (payload: RawAttendanceLog) => void,
): () => void {
  return followDataTopic(MQTT_TOPICS.attendanceLog, onLog);
}

function handleDataMessage(topic: string, rawText: string): void {
  const handler = dataTopicHandlers.get(topic);
  if (!handler) {
    return;
  }
  try {
    const parsed: unknown = JSON.parse(rawText);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      !Array.isArray(parsed)
    ) {
      handler(parsed);
    }
  } catch {
    // Ignore malformed JSON payloads on data topics.
  }
}

function publishOnlinePresence(client: MqttClient, clientId: string): void {
  if (!client.connected) {
    return;
  }

  const presenceTopic = getPresenceTopic(clientId);
  const payload = JSON.stringify(
    createPresencePayload(clientId, 'online', 'connected'),
  );
  client.publish(presenceTopic, payload, { qos: 1, retain: true });
}

function getClientInstance(): MqttClient | null {
  return clientInstance;
}

export function connectMQTT(
  callbacks: MqttCallbacks,
): Promise<MqttClient | null> {
  currentCallbacks = callbacks;
  isManualDisconnect = false;

  // Prevent duplicate simultaneous MQTT clients.
  const existing = getClientInstance();
  if (existing) {
    if (existing.connected) {
      callbacks.onStatusChange('connected', null);
      subscribeToEvacuation(existing);
    }
    return Promise.resolve(existing);
  }

  if (connectInFlight) {
    return connectInFlight;
  }

  const generation = ++connectionGeneration;
  callbacks.onStatusChange('connecting', null);

  const pendingConnect = (async (): Promise<MqttClient | null> => {
    const clientId = await getOrCreateMqttClientId(callbacks.clientIdSeed);
    if (generation !== connectionGeneration || isManualDisconnect) {
      return null;
    }

    const concurrentClient = getClientInstance();
    if (concurrentClient) {
      if (concurrentClient.connected) {
        currentCallbacks?.onStatusChange('connected', null);
        subscribeToEvacuation(concurrentClient);
      }
      return concurrentClient;
    }

    activeClientId = clientId;
    const presenceTopic = getPresenceTopic(clientId);
    const willPayload = JSON.stringify(
      createPresencePayload(clientId, 'offline', 'unexpected_disconnect'),
    );
    const brokerUrl = APP_CONFIG.MQTT_BROKER_URL;

    if (__DEV__) {
      console.log(
        `[MQTT][connect] target=${
          APP_CONFIG.MQTT_BROKER_TARGET
        } broker=${redactCredentials(brokerUrl)} clientId=${clientId}`,
      );
    }

    const client = mqtt.connect(brokerUrl, {
      clientId,
      protocolVersion: 4,
      // Persistent session with stable clientId: broker queues QoS 1 messages
      // while offline and replays them on reconnect.
      clean: false,
      // Managed by computeReconnectDelayMs exponential backoff + jitter.
      reconnectPeriod: 0,
      connectTimeout: APP_CONFIG.MQTT_CONNECT_TIMEOUT_MS,
      keepalive: 30,
      will: {
        topic: presenceTopic,
        payload: Buffer.from(willPayload, 'utf8'),
        qos: 1,
        retain: true,
      },
    });

    client.on('connect', () => {
      if (clientInstance !== client) {
        return;
      }
      reconnectAttempt = 0;
      clearReconnectTimer();
      isSubscribing = false;
      if (__DEV__) {
        console.log(
          `[MQTT][connected] broker=${redactCredentials(
            brokerUrl,
          )} clientId=${clientId}`,
        );
      }
      currentCallbacks?.onStatusChange('connected', null);
      subscribeToEvacuation(client);
      subscribeDataTopics(client);
      publishOnlinePresence(client, clientId);
    });

    client.on('reconnect', () => {
      if (clientInstance !== client) {
        return;
      }
      currentCallbacks?.onStatusChange('reconnecting', null);
    });

    client.on('offline', () => {
      if (clientInstance !== client || isManualDisconnect) {
        return;
      }
      currentCallbacks?.onStatusChange(
        'reconnecting',
        'MQTT client offline. Reconnecting...',
      );
      scheduleReconnect();
    });

    client.on('close', () => {
      if (clientInstance !== client) {
        return;
      }
      if (isManualDisconnect) {
        currentCallbacks?.onStatusChange('disconnected', null);
        return;
      }
      currentCallbacks?.onStatusChange('reconnecting', null);
      scheduleReconnect();
    });

    client.on('error', err => {
      if (clientInstance !== client || isManualDisconnect) {
        return;
      }
      const message = err?.message || 'MQTT connection error';
      if (__DEV__) {
        const code = 'code' in err ? err.code : undefined;
        console.log(
          `[MQTT][error] broker=${redactCredentials(
            brokerUrl,
          )} clientId=${clientId} code=${String(
            code ?? 'none',
          )} message=${redactCredentials(message)} hint=${getMqttErrorHint(
            message,
            code,
          )}`,
        );
      }
      currentCallbacks?.onStatusChange('error', message);
      scheduleReconnect();
    });

    client.on('message', (topic, messageBuffer, packet) => {
      if (topic === MQTT_TOPICS.safe) {
        const rawText = messageBuffer.toString().trim();
        if (rawText.length === 0) {
          return;
        }

        try {
          const parsed: unknown = JSON.parse(rawText);
          if (
            typeof parsed === 'object' &&
            parsed !== null &&
            !Array.isArray(parsed)
          ) {
            const payload = parsed as RawMarkSafePayload;
            if (__DEV__) {
              console.log(
                `[MQTT][receive] topic=${topic} workerId=${String(
                  payload.workerId ?? 'none',
                )}`,
              );
            }
            currentCallbacks?.onSafeMessage?.(payload);
          }
        } catch {
          // Ignore malformed JSON payloads on the safe topic.
        }
        return;
      }

      if (topic !== MQTT_TOPICS.evacuation) {
        handleDataMessage(topic, messageBuffer.toString());
        return;
      }

      const rawText = messageBuffer.toString().trim();
      // Empty payload is the MQTT convention for clearing a retained evacuation.
      if (rawText.length === 0) {
        if (__DEV__) {
          console.log(
            `[MQTT][receive] topic=${topic} alarmId=none sequence=none retain=${Boolean(
              packet?.retain,
            )} (retained-clear)`,
          );
        }
        return;
      }

      try {
        const parsed: unknown = JSON.parse(rawText);
        if (
          typeof parsed === 'object' &&
          parsed !== null &&
          !Array.isArray(parsed)
        ) {
          const payload = parsed as RawEvacuationPayload;
          if (__DEV__) {
            console.log(
              `[MQTT][receive] topic=${topic} alarmId=${String(
                payload.alarmId ?? 'none',
              )} sequence=${String(
                payload.sequence ?? 'none',
              )} retain=${Boolean(packet?.retain)}`,
            );
          }
          currentCallbacks?.onEvacuationMessage(payload);
        }
      } catch {
        // Ignore malformed JSON payloads on the public practice topic.
      }
    });

    clientInstance = client;
    return client;
  })();

  connectInFlight = pendingConnect.finally(() => {
    if (connectInFlight === pendingConnect) {
      connectInFlight = null;
    }
  });

  return connectInFlight;
}

function publishQos1(
  topic: string,
  payload: string,
  retain: boolean = false,
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!clientInstance || !clientInstance.connected) {
      reject(
        new Error(
          'Not connected to MQTT broker. Wait for reconnection and try again.',
        ),
      );
      return;
    }

    clientInstance.publish(topic, payload, { qos: 1, retain }, err => {
      if (err) {
        reject(err);
        return;
      }
      resolve();
    });
  });
}

export async function publishMarkSafe(
  workerId: string,
  time: number = Date.now(),
  metadata?: MarkSafeMetadata,
): Promise<MarkSafePayload> {
  const payload = createMarkSafePayload(workerId, time, metadata);
  if (__DEV__) {
    console.log(
      `[MQTT][publish] broker=${redactCredentials(
        APP_CONFIG.MQTT_BROKER_URL,
      )} clientId=${activeClientId ?? 'none'} topic=${
        MQTT_TOPICS.safe
      } alarmId=${payload.alarmId ?? 'none'} workerId=${
        payload.workerId
      } retain=false qos=1`,
    );
  }
  await publishQos1(MQTT_TOPICS.safe, JSON.stringify(payload), false);
  return payload;
}

/** Tells one worker's phone that a manager checked them in as safe (QoS 1). */
export async function publishSafeConfirmation({
  alarmId,
  workerId,
  time,
}: SafeConfirmation): Promise<void> {
  const payload: SafeConfirmation = { alarmId, workerId, time };
  await publishQos1(getSafeConfirmedTopic(workerId), JSON.stringify(payload));
}

/** Copied field by field so workers' names never reach the broker. */
function toAttendancePayload({
  id,
  workerId,
  siteId,
  action,
  timestamp,
}: AttendancePayload): AttendancePayload {
  return { id, workerId, siteId, action, timestamp };
}

/** Sends one accepted scan to the scanned worker's own topic (QoS 1). */
export async function publishAttendance(
  entry: AttendancePayload,
): Promise<void> {
  await publishQos1(
    getAttendanceTopic(entry.workerId),
    JSON.stringify(toAttendancePayload(entry)),
  );
}

/** Broadcasts one accepted scan to the other manager phones (QoS 1). */
export async function publishAttendanceFeed(
  entry: AttendancePayload,
): Promise<void> {
  await publishQos1(
    MQTT_TOPICS.attendanceFeed,
    JSON.stringify(toAttendancePayload(entry)),
  );
}

/** Retains the scan log, so manager phones that connect later catch up. */
export async function publishAttendanceLog(
  entries: readonly AttendancePayload[],
): Promise<void> {
  await publishQos1(
    MQTT_TOPICS.attendanceLog,
    JSON.stringify({ entries: entries.map(toAttendancePayload) }),
    true,
  );
}

/** Shares site-wide totals. Retained, so phones that connect later get them. */
export async function publishSiteOccupancy({
  onSite,
  checkedInToday,
  asOf,
  countedAt,
}: SiteOccupancy): Promise<void> {
  const payload: SiteOccupancy = { onSite, checkedInToday, asOf, countedAt };
  await publishQos1(MQTT_TOPICS.occupancy, JSON.stringify(payload), true);
}

export async function publishEvacuationTrigger(input: {
  alarmId: string;
  message: string;
  siteId?: string;
  sequence?: number;
  triggeredBy?: string;
  issuedAt?: number;
}): Promise<EvacuationPublishPayload> {
  const payload: EvacuationPublishPayload = {
    alarmId: input.alarmId,
    message: input.message,
    siteId: input.siteId ?? APP_CONFIG.CURRENT_SITE_ID,
    issuedAt: input.issuedAt ?? Date.now(),
    ...(input.sequence !== undefined ? { sequence: input.sequence } : {}),
    triggeredBy: input.triggeredBy,
    status: 'ACTIVE',
  };
  if (__DEV__) {
    console.log(
      `[MQTT][publish] broker=${redactCredentials(
        APP_CONFIG.MQTT_BROKER_URL,
      )} clientId=${activeClientId ?? 'none'} topic=${
        MQTT_TOPICS.evacuation
      } alarmId=${payload.alarmId} sequence=${
        payload.sequence ?? 'none'
      } retain=true qos=1`,
    );
  }
  await publishQos1(MQTT_TOPICS.evacuation, JSON.stringify(payload), true);
  return payload;
}

/**
 * Tells every phone the evacuation is over (QoS 1). Retained in place of the
 * alarm, so a phone that was offline still gets the all-clear.
 */
export async function publishEvacuationEnd(
  payload: EvacuationEndPayload,
): Promise<void> {
  await publishQos1(MQTT_TOPICS.evacuation, JSON.stringify(payload), true);
}

/**
 * Clears any retained evacuation alarm on the broker by publishing an empty
 * payload with `retain: true` and `qos: 1`.
 */
export async function clearRetainedEvacuation(): Promise<void> {
  if (__DEV__) {
    console.log(
      `[MQTT][publish] broker=${redactCredentials(
        APP_CONFIG.MQTT_BROKER_URL,
      )} clientId=${activeClientId ?? 'none'} topic=${
        MQTT_TOPICS.evacuation
      } alarmId=CLEAR sequence=none retain=true qos=1`,
    );
  }
  await publishQos1(MQTT_TOPICS.evacuation, '', true);
}

export async function publishGateUnlock(input: {
  alarmId: string;
  triggeredBy: string;
  siteId?: string;
  issuedAt?: number;
}): Promise<GateUnlockPayload> {
  const payload: GateUnlockPayload = {
    siteId: input.siteId ?? APP_CONFIG.CURRENT_SITE_ID,
    alarmId: input.alarmId,
    triggeredBy: input.triggeredBy,
    action: 'UNLOCK_ALL',
    issuedAt: input.issuedAt ?? Date.now(),
  };
  await publishQos1(MQTT_TOPICS.gateUnlock, JSON.stringify(payload), false);
  return payload;
}

/**
 * High-level Manager evacuation trigger: generates a fresh unique alarmId and
 * strictly incrementing monotonic sequence, publishes the retained QoS 1
 * evacuation alert, and sends the QoS 1 gate/relay unlock signal.
 */
export async function triggerManagerEvacuation(input: {
  triggeredBy: string;
  lastSequence?: number | null;
  message?: string;
  siteId?: string;
  issuedAt?: number;
}): Promise<EvacuationPublishPayload> {
  const issuedAt = input.issuedAt ?? Date.now();
  const siteId = input.siteId ?? APP_CONFIG.CURRENT_SITE_ID;
  const epochSeconds = Math.floor(issuedAt / 1_000);
  const sequence = Math.max((input.lastSequence ?? 0) + 1, epochSeconds);
  const randomSuffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  const alarmId = `EVAC-${issuedAt.toString(36).toUpperCase()}-${randomSuffix}`;
  const message =
    input.message ??
    'Emergency evacuation triggered by site manager. Proceed to your assembly point immediately.';

  const published = await publishEvacuationTrigger({
    alarmId,
    message,
    siteId,
    sequence,
    triggeredBy: input.triggeredBy,
    issuedAt,
  });

  // Gate/relay unlock is best-effort after evacuation alert is PUBACK'd.
  await publishGateUnlock({
    alarmId,
    triggeredBy: input.triggeredBy,
    siteId,
    issuedAt,
  }).catch(() => undefined);

  return published;
}

export function reconnectMQTT(): void {
  isManualDisconnect = false;
  clearReconnectTimer();
  reconnectAttempt = 0;

  if (!clientInstance) {
    if (currentCallbacks && !connectInFlight) {
      connectMQTT(currentCallbacks).catch(() => undefined);
    }
    return;
  }

  if (!clientInstance.connected && !clientInstance.reconnecting) {
    currentCallbacks?.onStatusChange('reconnecting', null);
    clientInstance.reconnect();
  }
}

export function disconnectMQTT(): void {
  connectionGeneration += 1;
  isManualDisconnect = true;
  clearReconnectTimer();
  reconnectAttempt = 0;
  isSubscribing = false;
  connectInFlight = null;

  const client = clientInstance;
  const clientId = activeClientId;
  const callbacks = currentCallbacks;
  clientInstance = null;
  activeClientId = null;
  currentCallbacks = null;

  if (client) {
    let finished = false;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    const finishDisconnect = () => {
      if (finished) {
        return;
      }
      finished = true;
      if (fallbackTimer !== null) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      client.removeAllListeners();
      // Graceful end(false) sends MQTT DISCONNECT so the broker does not fire LWT.
      client.end(false);
    };

    if (client.connected && clientId) {
      const presenceTopic = getPresenceTopic(clientId);
      const offlinePayload = JSON.stringify(
        createPresencePayload(clientId, 'offline', 'graceful_disconnect'),
      );
      fallbackTimer = setTimeout(finishDisconnect, 500);
      client.publish(
        presenceTopic,
        offlinePayload,
        { qos: 1, retain: true },
        () => {
          finishDisconnect();
        },
      );
    } else {
      finishDisconnect();
    }
  }

  callbacks?.onStatusChange('disconnected', null);
}

/**
 * Resets cached clientIds in unit tests without affecting production runtime.
 */
export function resetMqttServiceForTests(): void {
  disconnectMQTT();
  dataTopicHandlers.clear();
  cachedClientIds.clear();
}
