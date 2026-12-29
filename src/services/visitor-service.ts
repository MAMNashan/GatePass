import { VISITOR_CONFIG } from '../constants/visitor-config';
import { useVisitorStore } from '../store/use-visitor-store';
import {
  ActiveVisitLookupResult,
  BookingLookupResult,
  PreRegisteredVisit,
  VisitorBadgePayload,
  VisitorCheckIn,
  VisitorProfile,
  VisitorVisit,
} from '../types/visitor';

/**
 * Visitor service helpers backed by `useVisitorStore`.
 * Keeps OTP verification and QR badge payload encoding cleanly separated from UI.
 */

export function findVisitorProfile(phoneInput: string): VisitorProfile | null {
  return useVisitorStore.getState().findReturningVisitor(phoneInput);
}

export function isVisitorOnSite(phoneInput: string): boolean {
  return useVisitorStore.getState().isVisitorOnSite(phoneInput);
}

export function verifyVisitorOtp(code: string): boolean {
  return code.trim() === VISITOR_CONFIG.DEMO_OTP;
}

export function searchBookings(query: string): PreRegisteredVisit[] {
  return useVisitorStore.getState().searchBookings(query);
}

export function findBooking(query: string): BookingLookupResult {
  return useVisitorStore.getState().lookupBooking(query);
}

export function searchActiveVisits(query: string): VisitorVisit[] {
  return useVisitorStore.getState().searchActiveVisits(query);
}

export function findActiveVisit(query: string): ActiveVisitLookupResult {
  return useVisitorStore.getState().lookupActiveVisit(query);
}

export function checkInVisitor(
  checkIn: VisitorCheckIn,
  now: number = Date.now(),
): VisitorVisit {
  return useVisitorStore.getState().checkInVisitor(checkIn, now);
}

export function signOutVisitor(
  passId: string,
  now: number = Date.now(),
): VisitorVisit | null {
  return useVisitorStore.getState().signOutVisitor(passId, now);
}

export function createVisitorBadgeQr(visit: VisitorVisit): string {
  const payload: VisitorBadgePayload = {
    type: 'VISITOR',
    passId: visit.passId,
    siteId: visit.siteId,
    ...(visit.zoneId ? { zoneId: visit.zoneId } : {}),
    fullName: visit.fullName,
    hostName: visit.hostName,
    visitType: visit.visitType,
    groupSize: visit.groupSize,
    status: visit.status,
    issuedAt: visit.checkedInAt,
  };
  return JSON.stringify(payload);
}
