import {
  CUSTOM_HOST,
  SAMPLE_VISITOR_HOSTS,
  VISITOR_CONFIG,
} from '../constants/visitor-config';
import {
  VisitorPersonalErrors,
  VisitorPersonalForm,
  VisitorVisitErrors,
  VisitorVisitForm,
  VisitPurpose,
} from '../types/visitor';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;
const { COUNTRY_CODE, MIN_GROUP_SIZE, MAX_GROUP_SIZE } = VISITOR_CONFIG;
const LOCAL_MOBILE_PATTERN = new RegExp(
  `^(?:0|(?:00)?${COUNTRY_CODE})(7\\d{8})$`,
);

/**
 * Normalizes a mobile number into E.164 format, or returns null when the
 * characters or digit length are invalid.
 */
export function normalizePhone(input: string): string | null {
  const compact = input.replace(/[\s()\-.]/gu, '');
  if (!/^\+?\d+$/u.test(compact)) {
    return null;
  }
  const digits = compact.replace('+', '');
  const local = LOCAL_MOBILE_PATTERN.exec(digits);
  if (local) {
    return `+${COUNTRY_CODE}${local[1]}`;
  }
  if (compact.startsWith('+')) {
    if (digits.startsWith(COUNTRY_CODE)) {
      return null;
    }
    return /^[1-9]\d{7,14}$/u.test(digits) ? `+${digits}` : null;
  }
  if (digits.startsWith('0') || digits.startsWith(COUNTRY_CODE)) {
    return null;
  }
  return /^[1-9]\d{9,14}$/u.test(digits) ? `+${digits}` : null;
}

/** Whole number within the allowed group range (2..50), or null. */
export function parseGroupSize(input: string): number | null {
  const trimmed = input.trim();
  if (!/^\d+$/u.test(trimmed)) {
    return null;
  }
  const size = Number(trimmed);
  return size >= MIN_GROUP_SIZE && size <= MAX_GROUP_SIZE ? size : null;
}

/** Parses optional comma- or newline-separated co-visitor names/notes. */
export function parseCoVisitorNames(input: string): string[] {
  return input
    .split(/[,\n]/u)
    .map(name => name.trim())
    .filter(name => name.length > 0);
}

/** Name of the chosen host, or an empty string if none is given yet. */
export function resolveHostName(form: VisitorVisitForm): string {
  if (form.hostSelection === CUSTOM_HOST) {
    return form.customHostName.trim();
  }
  return (
    SAMPLE_VISITOR_HOSTS.find(host => host.id === form.hostSelection)?.name ??
    ''
  );
}

/** Resolves the display label for a visit reason (uses custom text for "Other"). */
export function formatVisitPurpose(
  purpose: VisitPurpose | null,
  customPurpose?: string | null,
): string {
  if (!purpose) {
    return '';
  }
  if (purpose === 'Other') {
    const trimmed = customPurpose?.trim() ?? '';
    return trimmed ? `Other — ${trimmed}` : 'Other';
  }
  return purpose;
}

/** Inline validation for personal identity fields (Name, Phone, optional Email). */
export function validatePersonalDetails(
  form: VisitorPersonalForm,
): VisitorPersonalErrors {
  const errors: VisitorPersonalErrors = {};
  const email = form.email.trim();

  if (!form.fullName.trim()) {
    errors.fullName = 'Enter your full name.';
  }
  if (!normalizePhone(form.phone)) {
    errors.phone =
      'Enter a valid mobile number (e.g. 077 123 4567 or +1 415 555 2671).';
  }
  if (email && !EMAIL_PATTERN.test(email)) {
    errors.email = 'Enter a valid email address or leave this blank.';
  }
  return errors;
}

/** Strict inline validation for Step 3 visit details (Company, Host, Reason/Other). */
export function validateVisitDetails(
  form: VisitorVisitForm,
): VisitorVisitErrors {
  const errors: VisitorVisitErrors = {};

  if (!form.company.trim()) {
    errors.company = 'Enter your company or organization.';
  }
  if (!resolveHostName(form)) {
    errors.host =
      form.hostSelection === CUSTOM_HOST
        ? 'Enter your host’s full name.'
        : 'Select who you are visiting.';
  }
  if (!form.purpose) {
    errors.purpose = 'Select the reason for your visit.';
  } else if (form.purpose === 'Other' && !form.customPurpose.trim()) {
    errors.customPurpose = 'Specify your reason for visiting.';
  }
  return errors;
}

/**
 * Decodes a visitor badge QR (`passId`: `VIS-...`), a pre-registered invitation
 * QR (`bookingCode` / `visitorId`: `BK-...`), or a plain ID string.
 */
export function parseVisitorQrCode(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed.startsWith('{')) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (typeof parsed === 'object' && parsed !== null) {
        const record = parsed as Record<string, unknown>;
        const code =
          typeof record.passId === 'string'
            ? record.passId
            : typeof record.bookingCode === 'string'
            ? record.bookingCode
            : typeof record.visitorId === 'string'
            ? record.visitorId
            : null;
        return code && code.trim().length > 0
          ? code.trim().toUpperCase()
          : null;
      }
      return null;
    } catch {
      return null;
    }
  }
  return trimmed.toUpperCase();
}

/** Alias preserved for pre-registered QR invitation decoding. */
export function parsePreRegisteredQr(rawInput: string): string | null {
  return parseVisitorQrCode(rawInput);
}
