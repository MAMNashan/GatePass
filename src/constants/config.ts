import { ACTIVE_MQTT_TARGET, MQTT_BROKER_URL } from '../config/mqtt-config';
import { EmployeeProfile } from '../types/gatepass';

/**
 * Development & Practice Configuration
 *
 * NOTE: The public HiveMQ broker and client-generated JSON QR payloads are
 * for Day 1 onboarding / practice only. Production deployments must use
 * server-signed tokens (e.g. JWT/HMAC) and an authenticated private TLS broker.
 */
export const APP_CONFIG = {
  APP_NAME: 'GatePass',
  CURRENT_SITE_ID: 'SITE-1',
  QR_VALIDITY_MS: 30_000,
  QR_REFRESH_TICK_MS: 250,
  /** A worker just accepted is ignored until out of view this long. */
  SCAN_LOCK_DURATION_MS: 2_500,
  SCAN_RESULT_VISIBLE_MS: 5_000,
  ALL_CLEAR_VISIBLE_MS: 3_000,
  /** Gives a newer alarm time to arrive before a late all-clear is sent. */
  LATE_ALL_CLEAR_DELAY_MS: 2_000,
  EVACUATION_CONFIRM_PASSCODE: '1234',
  /**
   * Small icon on the worker's red alert that marks them safe without a
   * manager. For testing only: set to `false` to hide it everywhere.
   */
  SHOW_DEV_SELF_MARK_SAFE: __DEV__,

  // Replace 'nashan' with your approved project identifier if instructed.
  MQTT_PROJECT_ID: 'nashan',
  // Selected in src/config/mqtt-config.ts (auto / physical-device / public / simulator / emulator).
  MQTT_BROKER_TARGET: ACTIVE_MQTT_TARGET,
  MQTT_BROKER_URL,
  MQTT_SITE_SEGMENT: 'site-1',
  MQTT_CLIENT_ID_STORAGE_KEY: 'gatepass-mqtt-client-id',
  MQTT_DEVICE_ID_STORAGE_KEY: 'gatepass-mqtt-device-id',
  MQTT_RECONNECT_BASE_MS: 1_000,
  MQTT_RECONNECT_MAX_MS: 30_000,
  MQTT_RECONNECT_JITTER_RATIO: 0.25,
  MQTT_CONNECT_TIMEOUT_MS: 10_000,
} as const;

export const MQTT_TOPICS = {
  evacuation: `gatepass-${APP_CONFIG.MQTT_PROJECT_ID}/${APP_CONFIG.MQTT_SITE_SEGMENT}/evacuation`,
  safe: `gatepass-${APP_CONFIG.MQTT_PROJECT_ID}/${APP_CONFIG.MQTT_SITE_SEGMENT}/safe`,
  safeConfirmedPrefix: `gatepass-${APP_CONFIG.MQTT_PROJECT_ID}/${APP_CONFIG.MQTT_SITE_SEGMENT}/safe-confirmed`,
  gateUnlock: `gatepass-${APP_CONFIG.MQTT_PROJECT_ID}/${APP_CONFIG.MQTT_SITE_SEGMENT}/gate/unlock`,
  presencePrefix: `gatepass-${APP_CONFIG.MQTT_PROJECT_ID}/${APP_CONFIG.MQTT_SITE_SEGMENT}/presence`,
  attendancePrefix: `gatepass-${APP_CONFIG.MQTT_PROJECT_ID}/${APP_CONFIG.MQTT_SITE_SEGMENT}/attendance`,
  occupancy: `gatepass-${APP_CONFIG.MQTT_PROJECT_ID}/${APP_CONFIG.MQTT_SITE_SEGMENT}/occupancy`,
  // Manager phones only: these carry every worker's scans.
  attendanceFeed: `gatepass-${APP_CONFIG.MQTT_PROJECT_ID}/${APP_CONFIG.MQTT_SITE_SEGMENT}/manager/attendance-feed`,
  attendanceLog: `gatepass-${APP_CONFIG.MQTT_PROJECT_ID}/${APP_CONFIG.MQTT_SITE_SEGMENT}/manager/attendance-log`,
} as const;

export function getPresenceTopic(clientId: string): string {
  return `${MQTT_TOPICS.presencePrefix}/${clientId}`;
}

/** Each worker has their own topic, so a phone only receives its own scans. */
export function getAttendanceTopic(workerId: string): string {
  return `${MQTT_TOPICS.attendancePrefix}/${workerId}`;
}

/** Tells one worker's phone that a manager checked them in as safe. */
export function getSafeConfirmedTopic(workerId: string): string {
  return `${MQTT_TOPICS.safeConfirmedPrefix}/${workerId}`;
}

/**
 * Sample development employee records (non-production placeholder data).
 */
export const SAMPLE_CURRENT_WORKER: EmployeeProfile = {
  workerId: 'W001',
  name: 'Alex Perera (Sample)',
  department: 'Site Operations',
  siteId: APP_CONFIG.CURRENT_SITE_ID,
  role: 'Field Engineer',
  active: true,
};

export const SAMPLE_EMPLOYEE_DIRECTORY: Record<string, EmployeeProfile> = {
  W001: SAMPLE_CURRENT_WORKER,
  W002: {
    workerId: 'W002',
    name: 'Maya Silva (Sample)',
    department: 'Electrical Safety',
    siteId: APP_CONFIG.CURRENT_SITE_ID,
    role: 'Safety Officer',
    active: true,
  },
  W003: {
    workerId: 'W003',
    name: 'Liam Fernando (Sample)',
    department: 'Logistics',
    siteId: 'SITE-2',
    role: 'Site Coordinator',
    active: true,
  },
};
