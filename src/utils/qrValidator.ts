import { APP_CONFIG } from '../constants/config';
import { QrPassPayload, QrValidationResult } from '../types/gatepass';

const CLOCK_SKEW_TOLERANCE_MS = 5_000;

/**
 * Abstraction for future backend-issued, cryptographically signed tokens
 * (e.g. JWT / HMAC verification). Swapping the implementation here keeps the
 * GateScannerScreen UI unchanged.
 */
export type QrTokenVerifier = (
  rawValue: string,
  expectedSiteId: string,
  now?: number,
) => QrValidationResult;

/**
 * Creates a development QR pass payload with a 30-second validity window.
 * NOTE: Client-generated JSON is for onboarding practice only and is not
 * cryptographically tamper-proof.
 */
export function createQrPassPayload(
  workerId: string,
  siteId: string,
  now: number = Date.now(),
  validityMs: number = APP_CONFIG.QR_VALIDITY_MS,
): QrPassPayload {
  return {
    workerId,
    siteId,
    issuedAt: now,
    expiresAt: now + validityMs,
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Validates a scanned QR code string against format, completeness,
 * timestamps, site ID, and expiration rules.
 */
export const validateQrCode: QrTokenVerifier = (
  rawValue: string,
  expectedSiteId: string,
  now: number = Date.now(),
): QrValidationResult => {
  if (typeof rawValue !== 'string' || rawValue.trim().length === 0) {
    return {
      valid: false,
      reason: 'INVALID_FORMAT',
      message: 'Invalid QR format.',
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawValue);
  } catch {
    return {
      valid: false,
      reason: 'INVALID_FORMAT',
      message: 'Invalid QR format.',
    };
  }

  if (!isPlainObject(parsed)) {
    return {
      valid: false,
      reason: 'INVALID_FORMAT',
      message: 'Invalid QR format.',
    };
  }

  const { workerId, siteId, issuedAt, expiresAt } = parsed;

  if (
    typeof workerId !== 'string' ||
    workerId.trim().length === 0 ||
    typeof siteId !== 'string' ||
    siteId.trim().length === 0 ||
    issuedAt === undefined ||
    issuedAt === null ||
    expiresAt === undefined ||
    expiresAt === null
  ) {
    return {
      valid: false,
      reason: 'MISSING_INFO',
      message: 'Required information missing.',
      payload: {
        workerId: typeof workerId === 'string' ? workerId : undefined,
        siteId: typeof siteId === 'string' ? siteId : undefined,
      },
    };
  }

  const trimmedWorkerId = workerId.trim();
  const trimmedSiteId = siteId.trim();

  if (
    typeof issuedAt !== 'number' ||
    typeof expiresAt !== 'number' ||
    !Number.isFinite(issuedAt) ||
    !Number.isFinite(expiresAt) ||
    issuedAt <= 0 ||
    expiresAt <= issuedAt ||
    issuedAt > now + CLOCK_SKEW_TOLERANCE_MS
  ) {
    return {
      valid: false,
      reason: 'INVALID_TIMESTAMP',
      message: 'Invalid QR timestamp.',
      payload: {
        workerId: trimmedWorkerId,
        siteId: trimmedSiteId,
      },
    };
  }

  const payload: QrPassPayload = {
    workerId: trimmedWorkerId,
    siteId: trimmedSiteId,
    issuedAt,
    expiresAt,
  };

  if (payload.siteId !== expectedSiteId) {
    return {
      valid: false,
      reason: 'WRONG_SITE',
      message: `Wrong site. Expected ${expectedSiteId}, got ${payload.siteId}.`,
      payload,
    };
  }

  if (now > payload.expiresAt) {
    return {
      valid: false,
      reason: 'EXPIRED',
      message: 'QR code expired.',
      payload,
    };
  }

  return {
    valid: true,
    payload,
  };
};
