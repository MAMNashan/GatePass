import mqtt, { MqttClient } from 'mqtt';
import { APP_CONFIG, MQTT_TOPICS } from '../../constants/config';
import { MarkSafePayload, MqttConnectionStatus } from '../../types/gatepass';

export interface MqttCallbacks {
  onStatusChange: (status: MqttConnectionStatus, error?: string | null) => void;
  onEvacuationMessage: (payload: {
    alarmId?: unknown;
    message?: unknown;
  }) => void;
}

let clientInstance: MqttClient | null = null;
let currentCallbacks: MqttCallbacks | null = null;

export function createMarkSafePayload(
  workerId: string,
  time: number = Date.now(),
): MarkSafePayload {
  return {
    workerId,
    time,
  };
}

export function subscribeToEvacuation(
  client: MqttClient | null = clientInstance,
): void {
  if (!client || !client.connected) {
    return;
  }

  client.subscribe(MQTT_TOPICS.evacuation, { qos: 1 }, err => {
    if (err) {
      currentCallbacks?.onStatusChange(
        'error',
        `Subscription failed: ${err.message}`,
      );
    }
  });
}

export function connectMQTT(callbacks: MqttCallbacks): MqttClient {
  currentCallbacks = callbacks;

  // Prevent duplicate simultaneous MQTT clients
  if (clientInstance) {
    if (clientInstance.connected) {
      callbacks.onStatusChange('connected', null);
      subscribeToEvacuation(clientInstance);
    }
    return clientInstance;
  }

  callbacks.onStatusChange('connecting', null);

  const clientId = `gatepass-${APP_CONFIG.MQTT_PROJECT_ID}-${Math.random()
    .toString(16)
    .slice(2, 8)}`;

  const client = mqtt.connect(APP_CONFIG.MQTT_BROKER_URL, {
    clientId,
    // Persistent session: while we are briefly offline, the broker keeps
    // QoS 1 evacuation messages for this clientId and delivers them when we
    // reconnect. Any redelivered copy is dropped by the alarmId check.
    clean: false,
    reconnectPeriod: APP_CONFIG.MQTT_RECONNECT_PERIOD_MS,
    connectTimeout: APP_CONFIG.MQTT_CONNECT_TIMEOUT_MS,
    keepalive: 30,
  });

  client.on('connect', () => {
    currentCallbacks?.onStatusChange('connected', null);
    subscribeToEvacuation(client);
  });

  client.on('reconnect', () => {
    currentCallbacks?.onStatusChange('reconnecting', null);
  });

  client.on('offline', () => {
    currentCallbacks?.onStatusChange(
      'reconnecting',
      'MQTT client offline. Reconnecting...',
    );
  });

  client.on('close', () => {
    if (clientInstance) {
      currentCallbacks?.onStatusChange('reconnecting', null);
    } else {
      currentCallbacks?.onStatusChange('disconnected', null);
    }
  });

  client.on('error', err => {
    currentCallbacks?.onStatusChange(
      'error',
      err?.message ?? 'MQTT connection error',
    );
  });

  client.on('message', (topic, messageBuffer) => {
    if (topic !== MQTT_TOPICS.evacuation) {
      return;
    }

    try {
      const rawText = messageBuffer.toString();
      const parsed: unknown = JSON.parse(rawText);
      if (
        typeof parsed === 'object' &&
        parsed !== null &&
        !Array.isArray(parsed)
      ) {
        currentCallbacks?.onEvacuationMessage(
          parsed as { alarmId?: unknown; message?: unknown },
        );
      }
    } catch {
      // Ignore malformed JSON payloads on the public practice topic
    }
  });

  clientInstance = client;
  return client;
}

export function publishMarkSafe(
  workerId: string,
  time: number = Date.now(),
): Promise<MarkSafePayload> {
  return new Promise((resolve, reject) => {
    if (!clientInstance || !clientInstance.connected) {
      reject(
        new Error(
          'Not connected to MQTT broker. Wait for reconnection and try again.',
        ),
      );
      return;
    }

    const payload = createMarkSafePayload(workerId, time);
    const serialized = JSON.stringify(payload);

    // Use QoS 1 so the promise resolves only after broker PUBACK confirmation
    clientInstance.publish(MQTT_TOPICS.safe, serialized, { qos: 1 }, err => {
      if (err) {
        reject(err);
        return;
      }
      resolve(payload);
    });
  });
}

export function reconnectMQTT(): void {
  if (!clientInstance) {
    if (currentCallbacks) {
      connectMQTT(currentCallbacks);
    }
    return;
  }

  if (!clientInstance.connected && !clientInstance.reconnecting) {
    currentCallbacks?.onStatusChange('reconnecting', null);
    clientInstance.reconnect();
  }
}

export function disconnectMQTT(): void {
  const client = clientInstance;
  clientInstance = null;

  if (client) {
    client.removeAllListeners();
    client.end(true);
  }

  currentCallbacks?.onStatusChange('disconnected', null);
  currentCallbacks = null;
}
