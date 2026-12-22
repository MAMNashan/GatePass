/**
 * MQTT broker target selection (development).
 *
 * The app uses mqtt.js over WebSockets: React Native has no raw TCP sockets,
 * so the TCP listener on 1883 is NOT reachable from the app. Every `ws://`
 * target below needs the local HiveMQ broker running with a WebSocket
 * listener on port 8000, path /mqtt, published by Docker with `-p 8000:8000`.
 *
 * Cleartext `ws://` policy:
 * - iOS: Info.plist has NSAllowsLocalNetworking=true, which permits localhost
 *   and LAN IPs. A physical iPhone also needs Local Network permission
 *   (Settings > Privacy & Security > Local Network > GatePass).
 * - Android: debug builds allow cleartext; release builds do not.
 *
 * Switch brokers by changing ACTIVE_MQTT_TARGET below. Never put broker
 * credentials or the HiveMQ license key in this file.
 */
export type MqttBrokerTarget =
  | 'ios-simulator'
  | 'android-emulator'
  | 'physical-device'
  | 'public';

interface MqttBrokerEndpoint {
  protocol: 'ws' | 'wss';
  host: string;
  port: number;
  path: string;
}

/**
 * Your Mac's LAN IP, used by physical phones on the same Wi-Fi.
 * Find it on macOS with `ipconfig getifaddr en0` (Wi-Fi), then replace the
 * placeholder, e.g. '192.168.1.42'. Do not commit a personal IP if avoidable.
 */
const LAN_HOST = '192.168.x.x';
const LOCAL_WS_PORT = 8000;
const WS_PATH = '/mqtt';

export const MQTT_BROKER_ENDPOINTS: Record<
  MqttBrokerTarget,
  MqttBrokerEndpoint
> = {
  // The iOS Simulator shares the Mac's network stack, so localhost is the Mac.
  'ios-simulator': {
    protocol: 'ws',
    host: 'localhost',
    port: LOCAL_WS_PORT,
    path: WS_PATH,
  },
  // 10.0.2.2 is the Android Emulator alias for the host machine's localhost.
  'android-emulator': {
    protocol: 'ws',
    host: '10.0.2.2',
    port: LOCAL_WS_PORT,
    path: WS_PATH,
  },
  'physical-device': {
    protocol: 'ws',
    host: LAN_HOST,
    port: LOCAL_WS_PORT,
    path: WS_PATH,
  },
  public: {
    protocol: 'wss',
    host: 'broker.hivemq.com',
    port: 8884,
    path: WS_PATH,
  },
};

export const ACTIVE_MQTT_TARGET: MqttBrokerTarget = 'ios-simulator';

export function buildMqttBrokerUrl(endpoint: MqttBrokerEndpoint): string {
  return `${endpoint.protocol}://${endpoint.host}:${endpoint.port}${endpoint.path}`;
}

export const MQTT_BROKER_URL = buildMqttBrokerUrl(
  MQTT_BROKER_ENDPOINTS[ACTIVE_MQTT_TARGET],
);
