import AsyncStorage from '@react-native-async-storage/async-storage';
import { APP_CONFIG } from '../constants/config';

const DEVICE_TAG_LENGTH = 6;
const MAX_ACCOUNT_PREFIX_LENGTH = 16;

let cachedDeviceTag: string | null = null;

function generateDeviceTag(): string {
  const randomPart = Math.random().toString(16).slice(2);
  const timePart = Date.now().toString(16);
  return `${randomPart}${timePart}`
    .slice(0, DEVICE_TAG_LENGTH)
    .padEnd(DEVICE_TAG_LENGTH, '0');
}

function sanitizeSegment(raw: string, maxLength: number): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/gu, '-')
    .replace(/-+/gu, '-')
    .replace(/^-|-$/gu, '');
  return cleaned.slice(0, maxLength) || 'device';
}

/**
 * Returns a stable, per-installation device tag persisted in AsyncStorage so a
 * physical iPhone and an iOS Simulator never collide on the same MQTT clientId
 * even when signed in with the same account.
 */
export async function getOrCreateMqttDeviceTag(): Promise<string> {
  if (cachedDeviceTag) {
    return cachedDeviceTag;
  }

  try {
    const stored = await AsyncStorage.getItem(
      APP_CONFIG.MQTT_DEVICE_ID_STORAGE_KEY,
    );
    if (stored && stored.trim().length > 0) {
      cachedDeviceTag = sanitizeSegment(stored, DEVICE_TAG_LENGTH);
      return cachedDeviceTag;
    }
  } catch {
    // Fall back to an in-memory generated tag if storage read fails.
  }

  const nextTag = generateDeviceTag();
  cachedDeviceTag = nextTag;

  try {
    await AsyncStorage.setItem(APP_CONFIG.MQTT_DEVICE_ID_STORAGE_KEY, nextTag);
  } catch {
    // Keep in-memory tag if storage write fails.
  }

  return nextTag;
}

/**
 * Combines the account seed and per-device tag within 23 characters so the
 * unique device suffix is never truncated by clientId seed sanitization.
 */
export function buildDeviceScopedClientIdSeed(
  accountSeed: string | undefined,
  deviceTag: string,
): string {
  const safeTag = sanitizeSegment(deviceTag, DEVICE_TAG_LENGTH);
  if (!accountSeed || accountSeed.trim().length === 0) {
    return `dev-${safeTag}`;
  }
  const safeAccount = sanitizeSegment(accountSeed, MAX_ACCOUNT_PREFIX_LENGTH);
  return `${safeAccount}-${safeTag}`;
}

export function resetMqttDeviceTagForTests(): void {
  cachedDeviceTag = null;
}
