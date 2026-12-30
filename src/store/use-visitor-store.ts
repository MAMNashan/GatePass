import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { APP_CONFIG } from '../constants/config';
import {
  SAMPLE_PRE_REGISTERED_VISITS,
  SAMPLE_VISITOR_PROFILES,
} from '../constants/visitor-config';
import {
  ActiveVisitLookupResult,
  BookingLookupResult,
  PendingSignOutRecord,
  PreRegisteredVisit,
  SignOutSyncStatus,
  VisitorCheckIn,
  VisitorProfile,
  VisitorVisit,
} from '../types/visitor';
import { normalizePhone } from '../utils/visitor-validation';

const STORAGE_KEY = 'gatepass-visitor-storage';

/** No 0/O or 1/I, so a pass ID can be read off a badge and typed cleanly. */
const PASS_ID_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const PASS_ID_LENGTH = 6;

const normalizeCode = (input: string): string =>
  input.replace(/\s/gu, '').toUpperCase();

const normalizeText = (input: string): string => input.trim().toLowerCase();

function generatePassId(existingVisits: readonly VisitorVisit[]): string {
  const usedIds = new Set(existingVisits.map(visit => visit.passId));
  let passId: string;
  do {
    const code = Array.from(
      { length: PASS_ID_LENGTH },
      () =>
        PASS_ID_ALPHABET[Math.floor(Math.random() * PASS_ID_ALPHABET.length)],
    ).join('');
    passId = `VIS-${code}`;
  } while (usedIds.has(passId));
  return passId;
}

function matchesBookingQuery(
  booking: PreRegisteredVisit,
  rawQuery: string,
): boolean {
  const text = normalizeText(rawQuery);
  if (!text) {
    return true;
  }
  const code = normalizeCode(rawQuery);
  const phone = normalizePhone(rawQuery);
  const digitsOnly = rawQuery.replace(/\D/gu, '');

  if (booking.bookingCode === code || booking.bookingCode.includes(code)) {
    return true;
  }
  if (phone && booking.phone === phone) {
    return true;
  }
  if (digitsOnly.length >= 4 && booking.phone.includes(digitsOnly)) {
    return true;
  }
  if (booking.fullName.toLowerCase().includes(text)) {
    return true;
  }
  if (booking.email && booking.email.toLowerCase().includes(text)) {
    return true;
  }
  if (booking.company.toLowerCase().includes(text)) {
    return true;
  }
  return false;
}

export interface VisitorState {
  profiles: VisitorProfile[];
  bookings: PreRegisteredVisit[];
  /** Latest first. */
  visits: VisitorVisit[];
  /** Offline sign-out queue persisted locally until synced. */
  pendingSignOuts: PendingSignOutRecord[];
  hasHydrated: boolean;

  findReturningVisitor: (phoneInput: string) => VisitorProfile | null;
  isVisitorOnSite: (phoneInput: string) => boolean;
  searchBookings: (query: string) => PreRegisteredVisit[];
  lookupBooking: (query: string) => BookingLookupResult;
  searchActiveVisits: (query: string) => VisitorVisit[];
  lookupActiveVisit: (query: string) => ActiveVisitLookupResult;
  checkInVisitor: (checkIn: VisitorCheckIn, now?: number) => VisitorVisit;
  signOutVisitor: (
    passId: string,
    now?: number,
    options?: { syncStatus?: SignOutSyncStatus },
  ) => VisitorVisit | null;
  flushPendingSignOuts: () => number;
  resetVisitors: () => void;
}

const createInitialData = (): Pick<
  VisitorState,
  'profiles' | 'bookings' | 'visits' | 'pendingSignOuts'
> => ({
  profiles: SAMPLE_VISITOR_PROFILES.map(profile => ({ ...profile })),
  bookings: SAMPLE_PRE_REGISTERED_VISITS.map(booking => ({
    ...booking,
    coVisitorNames: [...booking.coVisitorNames],
  })),
  visits: [],
  pendingSignOuts: [],
});

export const useVisitorStore = create<VisitorState>()(
  persist(
    (set, get) => ({
      ...createInitialData(),
      hasHydrated: false,

      findReturningVisitor: phoneInput => {
        const phone = normalizePhone(phoneInput);
        if (!phone) {
          return null;
        }
        const savedProfile = get().profiles.find(
          profile => profile.phone === phone,
        );
        if (savedProfile) {
          return savedProfile;
        }
        const matchedVisit = get().visits.find(visit => visit.phone === phone);
        if (!matchedVisit) {
          return null;
        }
        return {
          phone: matchedVisit.phone,
          fullName: matchedVisit.fullName,
          company: matchedVisit.company,
          email: matchedVisit.email,
          lastVisitAt: matchedVisit.checkedInAt,
        };
      },

      isVisitorOnSite: phoneInput => {
        const phone = normalizePhone(phoneInput);
        if (!phone) {
          return false;
        }
        return get().visits.some(
          visit => visit.phone === phone && visit.status === 'CHECKED_IN',
        );
      },

      searchBookings: query => {
        const { bookings, visits } = get();
        const usedCodes = new Set(
          visits
            .map(visit => visit.bookingCode)
            .filter((code): code is string => code !== null),
        );
        const normalizedCode = normalizeCode(query);
        const linkedVisit = normalizedCode
          ? visits.find(visit => visit.passId === normalizedCode)
          : undefined;
        const effectiveQuery = linkedVisit?.bookingCode
          ? linkedVisit.bookingCode
          : linkedVisit?.phone
          ? linkedVisit.phone
          : query;

        return bookings.filter(
          booking =>
            !usedCodes.has(booking.bookingCode) &&
            matchesBookingQuery(booking, effectiveQuery),
        );
      },

      lookupBooking: query => {
        const trimmed = query.trim();
        if (!trimmed) {
          return { status: 'not_found' };
        }
        const { bookings, visits } = get();
        const normalizedCode = normalizeCode(trimmed);
        const linkedVisit = visits.find(
          visit => visit.passId === normalizedCode,
        );
        const effectiveQuery = linkedVisit?.bookingCode
          ? linkedVisit.bookingCode
          : linkedVisit?.phone
          ? linkedVisit.phone
          : trimmed;

        const matches = bookings.filter(booking =>
          matchesBookingQuery(booking, effectiveQuery),
        );
        const usedCodes = new Set(
          visits
            .map(visit => visit.bookingCode)
            .filter((code): code is string => code !== null),
        );
        const available = matches.find(
          match => !usedCodes.has(match.bookingCode),
        );

        if (available) {
          return { status: 'found', booking: available };
        }
        return { status: matches.length > 0 ? 'already_used' : 'not_found' };
      },

      searchActiveVisits: query => {
        const active = get().visits.filter(
          visit => visit.status === 'CHECKED_IN',
        );
        const text = normalizeText(query);
        if (!text) {
          return active;
        }
        const code = normalizeCode(query);
        const phone = normalizePhone(query);
        const digitsOnly = query.replace(/\D/gu, '');

        return active.filter(visit => {
          if (visit.passId === code || visit.passId.includes(code)) {
            return true;
          }
          if (
            visit.bookingCode &&
            (visit.bookingCode === code || visit.bookingCode.includes(code))
          ) {
            return true;
          }
          if (phone && visit.phone === phone) {
            return true;
          }
          if (digitsOnly.length >= 4 && visit.phone.includes(digitsOnly)) {
            return true;
          }
          if (visit.fullName.toLowerCase().includes(text)) {
            return true;
          }
          if (visit.company.toLowerCase().includes(text)) {
            return true;
          }
          return false;
        });
      },

      lookupActiveVisit: query => {
        const trimmed = query.trim();
        if (!trimmed) {
          return { status: 'not_found' };
        }
        const code = normalizeCode(trimmed);
        const phone = normalizePhone(trimmed);
        const text = normalizeText(trimmed);

        const matches = get().visits.filter(
          visit =>
            visit.passId === code ||
            (visit.bookingCode !== null && visit.bookingCode === code) ||
            (phone !== null && visit.phone === phone) ||
            visit.fullName.toLowerCase() === text,
        );
        const active = matches.find(visit => visit.status === 'CHECKED_IN');

        if (active) {
          return { status: 'found', visit: active };
        }
        return {
          status: matches.length > 0 ? 'already_signed_out' : 'not_found',
        };
      },

      checkInVisitor: (checkIn, now = Date.now()) => {
        const visit: VisitorVisit = {
          ...checkIn,
          customPurpose: checkIn.customPurpose?.trim() || null,
          faceCapture: checkIn.faceCapture ?? null,
          zoneId: checkIn.zoneId ?? null,
          zoneName: checkIn.zoneName ?? null,
          coVisitorNames: [...checkIn.coVisitorNames],
          passId: generatePassId(get().visits),
          siteId: checkIn.siteId ?? APP_CONFIG.CURRENT_SITE_ID,
          status: 'CHECKED_IN',
          checkedInAt: now,
          signedOutAt: null,
        };

        set(state => ({
          visits: [visit, ...state.visits],
          profiles: [
            {
              phone: visit.phone,
              fullName: visit.fullName,
              company: visit.company,
              email: visit.email,
              lastVisitAt: now,
            },
            ...state.profiles.filter(profile => profile.phone !== visit.phone),
          ],
        }));

        return visit;
      },

      signOutVisitor: (passId, now = Date.now(), options) => {
        const target = get().visits.find(
          visit => visit.passId === passId && visit.status === 'CHECKED_IN',
        );
        if (!target) {
          return null;
        }
        const syncStatus: SignOutSyncStatus = options?.syncStatus ?? 'SYNCED';
        const updatedVisit: VisitorVisit = {
          ...target,
          status: 'SIGNED_OUT',
          signedOutAt: now,
          signOutSyncStatus: syncStatus,
        };
        set(state => {
          const nextPending =
            syncStatus === 'PENDING_SYNC'
              ? [
                  {
                    id: `signout-${target.passId}-${now}`,
                    passId: target.passId,
                    bookingCode: target.bookingCode,
                    visitorName: target.fullName,
                    siteId: target.siteId,
                    signedOutAt: now,
                    queuedAt: now,
                  },
                  ...state.pendingSignOuts.filter(
                    item => item.passId !== target.passId,
                  ),
                ]
              : state.pendingSignOuts.filter(
                  item => item.passId !== target.passId,
                );

          return {
            visits: state.visits.map(visit =>
              visit.passId === passId && visit.status === 'CHECKED_IN'
                ? updatedVisit
                : visit,
            ),
            pendingSignOuts: nextPending,
          };
        });
        return updatedVisit;
      },

      flushPendingSignOuts: () => {
        const pending = get().pendingSignOuts;
        if (pending.length === 0) {
          return 0;
        }
        const pendingPassIds = new Set(pending.map(item => item.passId));
        set(state => ({
          visits: state.visits.map(visit =>
            pendingPassIds.has(visit.passId)
              ? { ...visit, signOutSyncStatus: 'SYNCED' }
              : visit,
          ),
          pendingSignOuts: [],
        }));
        return pending.length;
      },

      resetVisitors: () => set(createInitialData()),
    }),
    {
      name: STORAGE_KEY,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: state => ({
        profiles: state.profiles,
        bookings: state.bookings,
        visits: state.visits,
        pendingSignOuts: state.pendingSignOuts,
      }),
      onRehydrateStorage: () => () => {
        useVisitorStore.setState({ hasHydrated: true });
      },
    },
  ),
);
