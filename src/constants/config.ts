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
  SCAN_LOCK_DURATION_MS: 2_500,

  // Replace 'nashan' with your approved project identifier if instructed.
  MQTT_PROJECT_ID: 'nashan',
  MQTT_BROKER_URL: 'wss://broker.hivemq.com:8884/mqtt',
  MQTT_SITE_SEGMENT: 'site-1',
  MQTT_RECONNECT_PERIOD_MS: 4_000,
  MQTT_CONNECT_TIMEOUT_MS: 10_000,
} as const;

export const MQTT_TOPICS = {
  evacuation: `gatepass-${APP_CONFIG.MQTT_PROJECT_ID}/${APP_CONFIG.MQTT_SITE_SEGMENT}/evacuation`,
  safe: `gatepass-${APP_CONFIG.MQTT_PROJECT_ID}/${APP_CONFIG.MQTT_SITE_SEGMENT}/safe`,
} as const;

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
