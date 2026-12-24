import {
  ensureDatabaseSeeded,
  evacuationHistoryRepository,
  EvacuationHistoryRecord,
  EvacuationQrPayload,
  evacuationQrTokenRepository,
  profileRepository,
  QrTokenRecord,
} from '../../db';
import { EvacuationEventStatus, QrPassPayload } from '../../types/gatepass';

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
    const {
      token,
      evacuationId,
      alarmId,
      workerId,
      name,
      email,
      siteId,
      issuedAt,
    } = parsed;
    const rawEventId =
      typeof alarmId === 'string' && alarmId.trim().length > 0
        ? alarmId
        : typeof evacuationId === 'string' && evacuationId.trim().length > 0
        ? evacuationId
        : null;

    if (
      typeof token !== 'string' ||
      token.trim().length === 0 ||
      rawEventId === null ||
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

    const cleanEventId = rawEventId.trim();
    return {
      type: 'EVACUATION_QR',
      token: token.trim(),
      evacuationId: cleanEventId,
      alarmId: cleanEventId,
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

  const token = await evacuationQrTokenRepository.findByToken(payload.token);
  if (
    !token ||
    token.tokenKind !== 'evacuation' ||
    token.alarmId !== payload.alarmId ||
    token.workerId !== payload.workerId
  ) {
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
      token: string;
      evacuationId: string;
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
        | 'UNKNOWN_TOKEN'
        | 'UNKNOWN_WORKER'
        | 'ALREADY_CONSUMED'
        | 'REVOKED';
      message: string;
    };

/**
 * Strictly verifies a worker's Evacuation QR token scanned on the Manager's
 * Evacuation Scanner screen against WatermelonDB (`evacuation_qr_tokens` +
 * `profiles`), rejecting mismatched evacuation IDs, unknown/forged tokens,
 * revoked tokens, and already-consumed replays.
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
      message: 'Evacuation QR belongs to a different evacuation.',
    };
  }

  const [existingToken, profileById, profileByEmail] = await Promise.all([
    evacuationQrTokenRepository.findByToken(payload.token),
    profileRepository.findByWorkerId(payload.workerId),
    profileRepository.findByEmail(payload.email),
  ]);

  if (
    !existingToken ||
    existingToken.tokenKind !== 'evacuation' ||
    existingToken.alarmId !== payload.alarmId ||
    existingToken.workerId !== payload.workerId
  ) {
    return {
      valid: false,
      workerId: payload.workerId,
      siteId: payload.siteId,
      reason: 'UNKNOWN_TOKEN',
      message: 'Unknown or invalid evacuation QR token.',
    };
  }

  if (existingToken.status === 'revoked') {
    return {
      valid: false,
      workerId: payload.workerId,
      siteId: payload.siteId,
      reason: 'REVOKED',
      message: 'Evacuation QR token has been revoked.',
    };
  }

  if (existingToken.status === 'consumed') {
    return {
      valid: false,
      workerId: payload.workerId,
      siteId: payload.siteId,
      reason: 'ALREADY_CONSUMED',
      message: 'Evacuation QR already used. Worker is already marked safe.',
    };
  }

  const matchedProfile = profileById ?? profileByEmail;
  if (!matchedProfile) {
    return {
      valid: false,
      workerId: payload.workerId,
      siteId: payload.siteId,
      reason: 'UNKNOWN_WORKER',
      message: 'Worker profile not found in local database.',
    };
  }

  await evacuationQrTokenRepository.markTokenConsumed(
    existingToken.tokenId,
    now,
  );

  return {
    valid: true,
    token: existingToken.token,
    evacuationId: payload.evacuationId,
    alarmId: payload.alarmId,
    workerId: matchedProfile.workerId,
    workerName: matchedProfile.name,
    email: matchedProfile.email,
    siteId: matchedProfile.siteId,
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

export interface EvacuationTokenCounts {
  total: number;
  active: number;
  consumed: number;
  revoked: number;
  expired: number;
}

export interface EvacuationAuditSummary {
  alarmId: string;
  evacuationId: string;
  siteId: string;
  status: EvacuationEventStatus;
  message: string;
  receivedAt: number;
  clearedAt: number | null;
  safeWorkerCount: number;
  tokenCounts: EvacuationTokenCounts;
  tokens: QrTokenRecord[];
}

export interface WorkerEvacuationTokenAudit {
  workerId: string;
  evacuationTokens: QrTokenRecord[];
  accessTokenCount: number;
}

export function summarizeEvacuationTokens(
  tokens: readonly QrTokenRecord[],
): EvacuationTokenCounts {
  const counts: EvacuationTokenCounts = {
    total: tokens.length,
    active: 0,
    consumed: 0,
    revoked: 0,
    expired: 0,
  };
  for (const token of tokens) {
    switch (token.status) {
      case 'consumed':
        counts.consumed += 1;
        break;
      case 'revoked':
        counts.revoked += 1;
        break;
      case 'expired':
        counts.expired += 1;
        break;
      default:
        counts.active += 1;
        break;
    }
  }
  return counts;
}

function buildAuditSummary(
  history: EvacuationHistoryRecord,
  tokens: QrTokenRecord[],
): EvacuationAuditSummary {
  return {
    alarmId: history.alarmId,
    evacuationId: history.alarmId,
    siteId: history.siteId,
    status: history.status,
    message: history.message,
    receivedAt: history.receivedAt,
    clearedAt: history.clearedAt,
    safeWorkerCount: history.safeWorkers.length,
    tokenCounts: summarizeEvacuationTokens(tokens),
    tokens,
  };
}

/**
 * Read-only audit summary for a single evacuation combining `evacuation_history`
 * with its isolated per-worker `evacuation_qr_tokens`.
 */
export async function getEvacuationAuditSummary(
  alarmId: string,
): Promise<EvacuationAuditSummary | null> {
  const history = await evacuationHistoryRepository.findByAlarmId(alarmId);
  if (!history) {
    return null;
  }
  const tokens = await evacuationQrTokenRepository.listEvacuationTokensByAlarm(
    history.alarmId,
  );
  return buildAuditSummary(history, tokens);
}

/**
 * Read-only history summary across recent evacuations (e.g. morning vs evening)
 * without including standard Access QR tokens.
 */
export async function listEvacuationAuditSummaries(
  limit: number = 10,
): Promise<EvacuationAuditSummary[]> {
  const records = await evacuationHistoryRepository.listAll(limit);
  const summaries: EvacuationAuditSummary[] = [];

  for (const record of records) {
    const tokens =
      await evacuationQrTokenRepository.listEvacuationTokensByAlarm(
        record.alarmId,
      );
    summaries.push(buildAuditSummary(record, tokens));
  }

  return summaries;
}

/**
 * Read-only audit view for one worker's Evacuation QR token history across
 * multiple evacuations, alongside a count of isolated Access QR tokens.
 */
export async function getWorkerEvacuationTokenAudit(
  workerId: string,
): Promise<WorkerEvacuationTokenAudit> {
  const [evacuationTokens, accessTokens] = await Promise.all([
    evacuationQrTokenRepository.listEvacuationTokensByWorker(workerId),
    evacuationQrTokenRepository.listAccessTokensByWorker(workerId),
  ]);

  return {
    workerId: workerId.trim(),
    evacuationTokens,
    accessTokenCount: accessTokens.length,
  };
}
