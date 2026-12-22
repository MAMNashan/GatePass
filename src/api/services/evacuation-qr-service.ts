import {
  ensureDatabaseSeeded,
  EvacuationQrPayload,
  evacuationQrTokenRepository,
  profileRepository,
  QrTokenRecord,
} from '../../db';
import { QrPassPayload } from '../../types/gatepass';

export type EvacuationQrVerificationResult =
  | {
      valid: true;
      token: QrTokenRecord;
      payload: EvacuationQrPayload;
    }
  | {
      valid: false;
      reason:
        | 'INVALID_FORMAT'
        | 'NOT_FOUND'
        | 'WRONG_ALARM'
        | 'ALREADY_CONSUMED'
        | 'REVOKED';
      message: string;
    };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseEvacuationQrPayload(
  rawValue: string,
): EvacuationQrPayload | null {
  try {
    const parsed: unknown = JSON.parse(rawValue);
    if (!isRecord(parsed) || parsed.type !== 'EVACUATION_QR') {
      return null;
    }
    const { alarmId, workerId, name, email, siteId, issuedAt } = parsed;
    if (
      typeof alarmId !== 'string' ||
      alarmId.trim().length === 0 ||
      typeof workerId !== 'string' ||
      workerId.trim().length === 0 ||
      typeof name !== 'string' ||
      name.trim().length === 0 ||
      typeof email !== 'string' ||
      email.trim().length === 0 ||
      typeof siteId !== 'string' ||
      siteId.trim().length === 0 ||
      typeof issuedAt !== 'number' ||
      !Number.isFinite(issuedAt)
    ) {
      return null;
    }

    return {
      type: 'EVACUATION_QR',
      alarmId: alarmId.trim(),
      workerId: workerId.trim(),
      name: name.trim(),
      email: email.trim().toLowerCase(),
      siteId: siteId.trim(),
      issuedAt,
    };
  } catch {
    return null;
  }
}

/**
 * Issues or returns the deterministic per-evacuation, per-worker evacuation QR
 * token backed by the local `evacuation_qr_tokens` table.
 */
export async function issueWorkerEvacuationQrToken(input: {
  alarmId: string;
  workerId: string;
  name?: string;
  email?: string;
  siteId?: string;
  issuedAt?: number;
}): Promise<QrTokenRecord> {
  await ensureDatabaseSeeded();
  const profile = await profileRepository.findByWorkerId(input.workerId);
  const name = input.name ?? profile?.name ?? input.workerId;
  const email =
    input.email ?? profile?.email ?? `${input.workerId.toLowerCase()}@local`;
  const siteId = input.siteId ?? profile?.siteId ?? 'SITE-1';

  return evacuationQrTokenRepository.getOrCreateEvacuationToken({
    alarmId: input.alarmId,
    workerId: input.workerId,
    name,
    email,
    siteId,
    issuedAt: input.issuedAt ?? Date.now(),
  });
}

/**
 * Pre-issues per-evacuation, per-worker evacuation QR tokens for every active
 * profile on the given site.
 */
export async function issueSiteEvacuationQrTokens(
  alarmId: string,
  siteId: string,
  issuedAt: number = Date.now(),
): Promise<QrTokenRecord[]> {
  await ensureDatabaseSeeded();
  const siteProfiles = await profileRepository.listBySite(siteId);
  const activeWorkers = siteProfiles.filter(profile => profile.active);
  const tokens: QrTokenRecord[] = [];

  for (const profile of activeWorkers) {
    const token = await evacuationQrTokenRepository.getOrCreateEvacuationToken({
      alarmId,
      workerId: profile.workerId,
      name: profile.name,
      email: profile.email,
      siteId: profile.siteId,
      issuedAt,
    });
    tokens.push(token);
  }

  return tokens;
}

/**
 * Looks up and verifies a scanned evacuation QR payload against the local DB,
 * marking it consumed upon successful verification.
 */
export async function lookupAndVerifyEvacuationQr(
  rawValue: string,
  expectedAlarmId?: string,
  now: number = Date.now(),
): Promise<EvacuationQrVerificationResult> {
  const payload = parseEvacuationQrPayload(rawValue);
  if (!payload) {
    return {
      valid: false,
      reason: 'INVALID_FORMAT',
      message: 'Invalid evacuation QR format.',
    };
  }

  if (expectedAlarmId && payload.alarmId !== expectedAlarmId) {
    return {
      valid: false,
      reason: 'WRONG_ALARM',
      message: 'Evacuation QR belongs to a different alarm.',
    };
  }

  const token = await evacuationQrTokenRepository.findEvacuationToken(
    payload.alarmId,
    payload.workerId,
  );
  if (!token) {
    return {
      valid: false,
      reason: 'NOT_FOUND',
      message: 'Evacuation QR token not found in local database.',
    };
  }

  if (token.status === 'revoked') {
    return {
      valid: false,
      reason: 'REVOKED',
      message: 'Evacuation QR token has been revoked.',
    };
  }

  if (token.status === 'consumed') {
    return {
      valid: false,
      reason: 'ALREADY_CONSUMED',
      message: 'Worker has already been checked in for this evacuation.',
    };
  }

  const consumed =
    (await evacuationQrTokenRepository.markTokenConsumed(token.tokenId, now)) ??
    token;

  return {
    valid: true,
    token: consumed,
    payload,
  };
}

export type ManagerEvacuationScanResult =
  | {
      valid: true;
      alarmId: string;
      workerId: string;
      workerName: string;
      email: string;
      siteId: string;
      scannedAt: number;
    }
  | {
      valid: false;
      workerId?: string;
      siteId?: string;
      reason:
        | 'INVALID_FORMAT'
        | 'WRONG_ALARM'
        | 'UNKNOWN_WORKER'
        | 'ALREADY_CONSUMED'
        | 'REVOKED';
      message: string;
    };

/**
 * Verifies a worker's Evacuation QR token scanned on the Manager's Evacuation
 * Scanner screen against WatermelonDB (`profiles` and `evacuation_qr_tokens`),
 * identifying the exact worker and marking their evacuation token consumed.
 */
export async function verifyEvacuationQrForManagerScan(
  rawValue: string,
  activeAlarmId?: string,
  now: number = Date.now(),
): Promise<ManagerEvacuationScanResult> {
  await ensureDatabaseSeeded();
  const payload = parseEvacuationQrPayload(rawValue);
  if (!payload) {
    return {
      valid: false,
      reason: 'INVALID_FORMAT',
      message: 'Invalid evacuation QR format.',
    };
  }

  if (activeAlarmId && payload.alarmId !== activeAlarmId) {
    return {
      valid: false,
      workerId: payload.workerId,
      siteId: payload.siteId,
      reason: 'WRONG_ALARM',
      message: 'Evacuation QR belongs to a different alarm.',
    };
  }

  const [existingToken, profileById, profileByEmail] = await Promise.all([
    evacuationQrTokenRepository.findEvacuationToken(
      payload.alarmId,
      payload.workerId,
    ),
    profileRepository.findByWorkerId(payload.workerId),
    profileRepository.findByEmail(payload.email),
  ]);

  const matchedProfile = profileById ?? profileByEmail;

  if (existingToken?.status === 'revoked') {
    return {
      valid: false,
      workerId: payload.workerId,
      siteId: payload.siteId,
      reason: 'REVOKED',
      message: 'Evacuation QR token has been revoked.',
    };
  }

  if (existingToken?.status === 'consumed') {
    return {
      valid: false,
      workerId: payload.workerId,
      siteId: payload.siteId,
      reason: 'ALREADY_CONSUMED',
      message: 'Worker has already been checked in for this evacuation.',
    };
  }

  if (!existingToken && !matchedProfile) {
    return {
      valid: false,
      workerId: payload.workerId,
      siteId: payload.siteId,
      reason: 'UNKNOWN_WORKER',
      message: 'Worker not found in local database.',
    };
  }

  const resolvedWorkerId = matchedProfile?.workerId ?? payload.workerId;
  const resolvedName =
    matchedProfile?.name ?? existingToken?.name ?? payload.name;
  const resolvedEmail =
    matchedProfile?.email ?? existingToken?.email ?? payload.email;
  const resolvedSiteId =
    matchedProfile?.siteId ?? existingToken?.siteId ?? payload.siteId;

  const tokenRecord =
    existingToken ??
    (await evacuationQrTokenRepository.getOrCreateEvacuationToken({
      alarmId: payload.alarmId,
      workerId: resolvedWorkerId,
      name: resolvedName,
      email: resolvedEmail,
      siteId: resolvedSiteId,
      issuedAt: payload.issuedAt,
    }));

  await evacuationQrTokenRepository.markTokenConsumed(tokenRecord.tokenId, now);

  return {
    valid: true,
    alarmId: payload.alarmId,
    workerId: resolvedWorkerId,
    workerName: resolvedName,
    email: resolvedEmail,
    siteId: resolvedSiteId,
    scannedAt: now,
  };
}

/**
 * Records access QR pass token metadata in `evacuation_qr_tokens`.
 */
export async function recordAccessQrTokenMetadata(
  payload: QrPassPayload,
  options?: {
    name?: string;
    email?: string;
    consumedAt?: number | null;
    status?: 'active' | 'consumed';
  },
): Promise<QrTokenRecord> {
  await ensureDatabaseSeeded();
  const profile = await profileRepository.findByWorkerId(payload.workerId);
  const name = options?.name ?? profile?.name ?? payload.workerId;
  const email =
    options?.email ??
    profile?.email ??
    `${payload.workerId.toLowerCase()}@local`;

  return evacuationQrTokenRepository.upsertAccessToken({
    workerId: payload.workerId,
    name,
    email,
    siteId: payload.siteId,
    issuedAt: payload.issuedAt,
    expiresAt: payload.expiresAt,
    payloadJson: JSON.stringify(payload),
    status: options?.status ?? 'active',
    consumedAt: options?.consumedAt ?? null,
  });
}
