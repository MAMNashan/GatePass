export type VisitType = 'individual' | 'group';

export type VisitPurpose =
  | 'Meeting'
  | 'Delivery'
  | 'Maintenance'
  | 'Inspection'
  | 'Interview'
  | 'Other';

export type VisitStatus = 'CHECKED_IN' | 'SIGNED_OUT';

export type SignOutSyncStatus = 'SYNCED' | 'PENDING_SYNC';

export interface PendingSignOutRecord {
  id: string;
  passId: string;
  bookingCode: string | null;
  visitorName: string;
  siteId: string;
  signedOutAt: number;
  queuedAt: number;
}

export type QuickSignOutLookupErrorCode =
  | 'INVALID_FORMAT'
  | 'NOT_FOUND'
  | 'ALREADY_SIGNED_OUT';

export type QuickSignOutLookupResult =
  | {
      status: 'found';
      visit: VisitorVisit;
      matchedBy: 'qr' | 'manual';
    }
  | {
      status: 'error';
      code: QuickSignOutLookupErrorCode;
      message: string;
    };

export interface SignOutActionResult {
  visit: VisitorVisit;
  syncStatus: SignOutSyncStatus;
  queuedRecord: PendingSignOutRecord | null;
}

export type KioskCameraPermissionState =
  | 'granted'
  | 'not-determined'
  | 'denied'
  | 'unavailable';

export type SiteZoneCategory =
  | 'entry'
  | 'reception'
  | 'building'
  | 'parking'
  | 'muster';

export interface SiteZone {
  id: string;
  name: string;
  shortLabel: string;
  category: SiteZoneCategory;
  guidance: string;
  accessLevel: string;
  /** Isometric anchor coordinates in the 420x270 SVG canvas. */
  x: number;
  y: number;
  width: number;
  depth: number;
  height: number;
}

export interface VisitorSiteInfo {
  id: string;
  name: string;
  address: string;
  operatingHours: string;
  receptionContact: string;
  securityPhone: string;
  emergencyInstructions: string;
  musterPoint: string;
  defaultZoneId: string;
  zones: readonly SiteZone[];
}

export interface VisitorHost {
  id: string;
  name: string;
  department: string;
}

/** Optional face capture metadata captured during kiosk registration. */
export interface VisitorFaceCapture {
  id: string;
  capturedAt: number;
  /** Local or mock image URI for preview/review. */
  uri: string;
}

/** Saved details of someone who has visited before, keyed by phone. */
export interface VisitorProfile {
  /** Normalized E.164 phone number, e.g. "+94771234567". */
  phone: string;
  fullName: string;
  company: string;
  email: string | null;
  lastVisitAt: number | null;
}

/** Everything needed to check a visitor in, already validated. */
export interface VisitorCheckIn {
  phone: string;
  fullName: string;
  company: string;
  email: string | null;
  hostName: string;
  purpose: VisitPurpose;
  /** Custom visit reason text when purpose === 'Other'. */
  customPurpose?: string | null;
  visitType: VisitType;
  /** Everyone in the party including the lead visitor. 1 for individuals. */
  groupSize: number;
  /** Optional names/notes of accompanying visitors for group visits. */
  coVisitorNames: string[];
  /** Optional face capture metadata; null when skipped. */
  faceCapture?: VisitorFaceCapture | null;
  /** Selected site ID (defaults to APP_CONFIG.CURRENT_SITE_ID). */
  siteId?: string;
  /** Selected site map zone ID & name, if chosen in Site Information. */
  zoneId?: string | null;
  zoneName?: string | null;
  /** Set when the visit was booked in advance. */
  bookingCode: string | null;
}

export interface PreRegisteredGroupMember {
  id: string;
  fullName: string;
  role: string;
  confirmed: boolean;
}

export interface PreRegisteredVisit extends VisitorCheckIn {
  bookingCode: string;
  scheduledTime: string;
  groupMembers?: readonly PreRegisteredGroupMember[];
}

export interface VisitorVisit extends VisitorCheckIn {
  passId: string;
  siteId: string;
  status: VisitStatus;
  checkedInAt: number;
  signedOutAt: number | null;
  signOutSyncStatus?: SignOutSyncStatus;
}

/** Structured QR badge payload rendered on the digital visitor badge. */
export interface VisitorBadgePayload {
  type: 'VISITOR';
  passId: string;
  siteId: string;
  zoneId?: string | null;
  fullName: string;
  hostName: string;
  visitType: VisitType;
  groupSize: number;
  status: VisitStatus;
  issuedAt: number;
}

/** Result of generating and saving/sharing a downloadable visitor badge PDF. */
export interface VisitorBadgePdfResult {
  fileName: string;
  mimeType: 'application/pdf';
  pdfContent: string;
  base64: string;
  sizeBytes: number;
  deliveredVia: 'share' | 'generated';
  summaryMessage: string;
}

/** Host picker value: a listed host's id, "custom", or nothing chosen yet. */
export type HostSelection = string | null;

/** Raw personal identity values collected in Step 2 (returning edit or new visitor). */
export interface VisitorPersonalForm {
  fullName: string;
  phone: string;
  email: string;
}

export type VisitorPersonalErrors = Partial<
  Record<'fullName' | 'phone' | 'email', string>
>;

/** Raw visit details values collected in Step 3. */
export interface VisitorVisitForm {
  company: string;
  hostSelection: HostSelection;
  customHostName: string;
  purpose: VisitPurpose | null;
  customPurpose: string;
}

export type VisitorVisitErrors = Partial<
  Record<'company' | 'host' | 'purpose' | 'customPurpose', string>
>;

export type BookingLookupResult =
  | { status: 'found'; booking: PreRegisteredVisit }
  | { status: 'already_used' }
  | { status: 'not_found' };

export type ActiveVisitLookupResult =
  | { status: 'found'; visit: VisitorVisit }
  | { status: 'already_signed_out' }
  | { status: 'not_found' };
