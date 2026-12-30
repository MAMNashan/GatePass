import { useVisitorStore } from '../../store/use-visitor-store';
import {
  QuickSignOutLookupResult,
  SignOutActionResult,
  SignOutSyncStatus,
  VisitorVisit,
} from '../../types/visitor';
import {
  normalizePhone,
  parseVisitorQrCode,
} from '../../utils/visitor-validation';

const UNIFIED_ID_PATTERN = /^(?:VIS-[A-Z0-9]{4,12}|BK-[A-Z0-9]{3,12})$/u;

function resolveLookupQuery(
  rawValue: string,
  matchedBy: 'qr' | 'manual',
): QuickSignOutLookupResult {
  const result = useVisitorStore.getState().lookupActiveVisit(rawValue);
  if (result.status === 'found') {
    return {
      status: 'found',
      visit: result.visit,
      matchedBy,
    };
  }
  if (result.status === 'already_signed_out') {
    return {
      status: 'error',
      code: 'ALREADY_SIGNED_OUT',
      message: 'This visitor has already signed out.',
    };
  }
  return {
    status: 'error',
    code: 'NOT_FOUND',
    message:
      matchedBy === 'qr'
        ? `No active visit found for QR "${rawValue}". Try scanning again or use Manual Lookup.`
        : 'No active visit found. Check your VIS-... Pass ID, BK-... Booking Code, or mobile number.',
  };
}

/**
 * Validates a scanned visitor QR payload (VIS-... badge QR or BK-... booking QR)
 * and resolves the corresponding active on-site visit.
 */
export function resolveQuickSignOutScan(
  rawQr: string,
): QuickSignOutLookupResult {
  const decoded = parseVisitorQrCode(rawQr);
  if (!decoded) {
    return {
      status: 'error',
      code: 'INVALID_FORMAT',
      message:
        'QR code could not be recognised. Hold steady and try again or use Manual Lookup.',
    };
  }
  return resolveLookupQuery(decoded, 'qr');
}

/**
 * Validates manual fallback input (unified VIS- / BK- reference ID, registered
 * mobile number, or visitor name) and resolves the matching active visit.
 */
export function resolveQuickSignOutManual(
  query: string,
): QuickSignOutLookupResult {
  const trimmed = query.trim();
  if (!trimmed) {
    return {
      status: 'error',
      code: 'INVALID_FORMAT',
      message:
        'Enter a VIS-... Pass ID, BK-... Booking Code, or mobile number.',
    };
  }

  const normalizedId = trimmed.replace(/\s/gu, '').toUpperCase();
  const looksLikeReference =
    normalizedId.startsWith('VIS-') || normalizedId.startsWith('BK-');

  if (
    looksLikeReference &&
    !UNIFIED_ID_PATTERN.test(normalizedId) &&
    !normalizePhone(trimmed)
  ) {
    return {
      status: 'error',
      code: 'INVALID_FORMAT',
      message:
        'Invalid reference ID format. Enter a full VIS-... or BK-... code.',
    };
  }

  return resolveLookupQuery(trimmed, 'manual');
}

/**
 * Closes an active visit and records the departure timestamp.
 * When offline, the sign-out still succeeds locally and is queued in
 * `pendingSignOuts` for automatic background sync once connectivity returns.
 */
export function executeVisitorSignOut(
  visit: VisitorVisit,
  options: { isOnline: boolean; now?: number },
): SignOutActionResult {
  const signedOutAt = options.now ?? Date.now();
  const syncStatus: SignOutSyncStatus = options.isOnline
    ? 'SYNCED'
    : 'PENDING_SYNC';
  const store = useVisitorStore.getState();

  const updated = store.signOutVisitor(visit.passId, signedOutAt, {
    syncStatus,
  }) ?? {
    ...visit,
    status: 'SIGNED_OUT',
    signedOutAt,
    signOutSyncStatus: syncStatus,
  };

  const queuedRecord =
    syncStatus === 'PENDING_SYNC'
      ? useVisitorStore
          .getState()
          .pendingSignOuts.find(item => item.passId === updated.passId) ?? null
      : null;

  return {
    visit: updated,
    syncStatus,
    queuedRecord,
  };
}

/** Flushes locally queued offline sign-outs once network connectivity returns. */
export function syncPendingVisitorSignOuts(): number {
  return useVisitorStore.getState().flushPendingSignOuts();
}
