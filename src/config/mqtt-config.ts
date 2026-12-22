import { NativeModules, Platform } from 'react-native';

/**
 * MQTT broker target selection.
 *
 * The app uses mqtt.js over WebSockets: React Native has no raw TCP sockets,
 * so the TCP listener on 1883 is NOT reachable from the app. Every `ws://`
 * target below needs the local HiveMQ broker running with a WebSocket
 * listener on port 8000, path /mqtt, published by Docker with `-p 8000:8000`.
 *
 * Choosing a target via `ACTIVE_MQTT_TARGET`:
 * - `'auto'` (default):
 *   - iOS Simulator (Metro localhost) -> `ws://localhost:8000/mqtt`
 *   - Android Emulator (Metro localhost / 10.0.2.2) -> `ws://10.0.2.2:8000/mqtt`
 *   - Physical iOS/Android debug build on same Wi-Fi -> automatically extracts
 *     your Mac's LAN IP from Metro's `scriptURL` (`ws://<LAN_IP>:8000/mqtt`)
 *   - Standalone / Release builds (or when Metro host is unavailable and
 *     `LAN_HOST` is unset) -> `wss://broker.hivemq.com:8884/mqtt`
 * - `'physical-device'`: Force same-Wi-Fi local HiveMQ using `LAN_HOST` below
 *   (or Metro's LAN host if `LAN_HOST` is left as placeholder).
 * - `'public'`: Force public HiveMQ over TLS (`wss://broker.hivemq.com:8884/mqtt`)
 *   for cross-network testing (e.g. cellular + Wi-Fi or Release builds).
 * - `'ios-simulator'` / `'android-emulator'`: Force simulator/emulator host.
 *
 * Cleartext `ws://` policy:
 * - iOS: `ios/GatePass/Info.plist` sets `NSAllowsLocalNetworking=true` and
 *   `NSLocalNetworkUsageDescription`, permitting localhost and LAN IPs once
 *   Local Network permission is granted on a physical iPhone.
 * - Android: debug builds allow cleartext (`usesCleartextTraffic=true`);
 *   release builds block cleartext and require `wss://` (`public` or TLS).
 *
 * Never put broker credentials or the HiveMQ license key in this file.
 */
export type MqttBrokerTarget =
  | 'auto'
  | 'ios-simulator'
  | 'android-emulator'
  | 'physical-device'
  | 'public';

export interface MqttBrokerEndpoint {
  protocol: 'ws' | 'wss';
  host: string;
  port: number;
  path: string;
}

export interface ResolveMqttBrokerOptions {
  platformOS?: string;
  scriptURL?: string | null;
  lanHost?: string;
  isDev?: boolean;
}

/**
 * Optional pinned Mac LAN IP for physical phones on the same Wi-Fi when not
 * using Metro auto-detection (e.g. `'192.168.1.42'`).
 * Find it on macOS with `ipconfig getifaddr en0` (Wi-Fi).
 * Leave as `'192.168.x.x'` to avoid committing a personal IP.
 */
export const LAN_HOST = '192.168.x.x';
const LOCAL_WS_PORT = 8000;
const WS_PATH = '/mqtt';

export const MQTT_BROKER_ENDPOINTS: Record<
  Exclude<MqttBrokerTarget, 'auto'>,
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

/**
 * Switch targets here if needed:
 * - `'public'` (default) -> Cross-device TLS HiveMQ (`wss://broker.hivemq.com:8884/mqtt`)
 *                           so physical iPhones, Android phones, and Simulators all
 *                           connect to the exact same broker (no split-brain).
 * - `'physical-device'`  -> Same-Wi-Fi local HiveMQ (`ws://<LAN_HOST>:8000/mqtt`)
 * - `'auto'`             -> Local Metro host in Debug (`localhost` / `10.0.2.2` / LAN IP),
 *                           falling back to `public` when detached or in Release
 */
export const ACTIVE_MQTT_TARGET: MqttBrokerTarget = 'public';

export function buildMqttBrokerUrl(endpoint: MqttBrokerEndpoint): string {
  return `${endpoint.protocol}://${endpoint.host}:${endpoint.port}${endpoint.path}`;
}

export function extractHostFromScriptUrl(
  scriptURL?: string | null,
): string | null {
  if (typeof scriptURL !== 'string') {
    return null;
  }
  const match = /^https?:\/\/([^/:?#]+)/iu.exec(scriptURL.trim());
  const host = match?.[1]?.trim();
  return host && host.length > 0 ? host : null;
}

export function isLoopbackHost(host: string): boolean {
  const normalized = host.trim().toLowerCase();
  return (
    normalized === 'localhost' ||
    normalized === '127.0.0.1' ||
    normalized === '::1' ||
    normalized === '[::1]'
  );
}

export function isPlaceholderLanHost(host: string): boolean {
  const trimmed = host.trim();
  return trimmed.length === 0 || /^[\d.]*x[\d.x]*$/iu.test(trimmed);
}

function readRuntimeScriptUrl(): string | null {
  const modules = NativeModules as
    | { SourceCode?: { scriptURL?: unknown } }
    | undefined;
  const scriptURL = modules?.SourceCode?.scriptURL;
  return typeof scriptURL === 'string' ? scriptURL : null;
}

export function resolveMqttBrokerEndpoint(
  target: MqttBrokerTarget = ACTIVE_MQTT_TARGET,
  options?: ResolveMqttBrokerOptions,
): MqttBrokerEndpoint {
  const platformOS = options?.platformOS ?? Platform.OS;
  const scriptURL =
    options && 'scriptURL' in options
      ? options.scriptURL
      : readRuntimeScriptUrl();
  const lanHost = options?.lanHost ?? LAN_HOST;
  const isDev = options?.isDev ?? __DEV__;

  if (target === 'public') {
    return MQTT_BROKER_ENDPOINTS.public;
  }

  if (target === 'ios-simulator') {
    return MQTT_BROKER_ENDPOINTS['ios-simulator'];
  }

  if (target === 'android-emulator') {
    return MQTT_BROKER_ENDPOINTS['android-emulator'];
  }

  const scriptHost = extractHostFromScriptUrl(scriptURL);

  if (target === 'physical-device') {
    if (!isPlaceholderLanHost(lanHost)) {
      return {
        protocol: 'ws',
        host: lanHost.trim(),
        port: LOCAL_WS_PORT,
        path: WS_PATH,
      };
    }
    if (scriptHost && !isLoopbackHost(scriptHost)) {
      return {
        protocol: 'ws',
        host: scriptHost,
        port: LOCAL_WS_PORT,
        path: WS_PATH,
      };
    }
    // Avoid dialing a literal placeholder like '192.168.x.x'; fall back to public TLS.
    return MQTT_BROKER_ENDPOINTS.public;
  }

  // 'auto' target
  if (!isDev) {
    return MQTT_BROKER_ENDPOINTS.public;
  }

  if (scriptHost) {
    if (!isLoopbackHost(scriptHost)) {
      return {
        protocol: 'ws',
        host: scriptHost,
        port: LOCAL_WS_PORT,
        path: WS_PATH,
      };
    }
    if (platformOS === 'android') {
      return MQTT_BROKER_ENDPOINTS['android-emulator'];
    }
    return MQTT_BROKER_ENDPOINTS['ios-simulator'];
  }

  if (!isPlaceholderLanHost(lanHost)) {
    return {
      protocol: 'ws',
      host: lanHost.trim(),
      port: LOCAL_WS_PORT,
      path: WS_PATH,
    };
  }

  return MQTT_BROKER_ENDPOINTS.public;
}

export function resolveMqttBrokerUrl(
  target: MqttBrokerTarget = ACTIVE_MQTT_TARGET,
  options?: ResolveMqttBrokerOptions,
): string {
  return buildMqttBrokerUrl(resolveMqttBrokerEndpoint(target, options));
}

export const MQTT_BROKER_URL = resolveMqttBrokerUrl(ACTIVE_MQTT_TARGET);
