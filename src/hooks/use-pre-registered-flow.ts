import { useMemo, useState } from 'react';
import { APP_CONFIG } from '../constants/config';
import { getVisitorSiteById } from '../constants/visitor-config';
import { checkInVisitor, findBooking } from '../services/visitor-service';
import { useVisitorStore } from '../store/use-visitor-store';
import {
  PreRegisteredGroupMember,
  PreRegisteredVisit,
  VisitorBadgePdfResult,
  VisitorFaceCapture,
  VisitorVisit,
} from '../types/visitor';
import { parsePreRegisteredQr } from '../utils/visitor-validation';

export type PreRegisteredStep =
  | 'scan-lookup'
  | 'confirm-info'
  | 'face-capture'
  | 'group-details'
  | 'terms'
  | 'site-map'
  | 'review'
  | 'badge'
  | 'welcome';

function buildInitialGroupMembers(
  booking: PreRegisteredVisit,
): PreRegisteredGroupMember[] {
  if (booking.groupMembers && booking.groupMembers.length > 0) {
    return booking.groupMembers.map(member => ({ ...member }));
  }
  return booking.coVisitorNames.map((name, index) => ({
    id: `GM-${index + 1}`,
    fullName: name,
    role: 'Accompanying Visitor',
    confirmed: true,
  }));
}

/** Manages state and dynamic step progression for Pre-registered Visitor Mode. */
export function usePreRegisteredFlow(onLeave: () => void) {
  const defaultSite = getVisitorSiteById(APP_CONFIG.CURRENT_SITE_ID);
  const bookings = useVisitorStore(state => state.bookings);
  const visits = useVisitorStore(state => state.visits);
  const searchBookings = useVisitorStore(state => state.searchBookings);

  const [step, setStep] = useState<PreRegisteredStep>('scan-lookup');
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [booking, setBooking] = useState<PreRegisteredVisit | null>(null);
  const [faceCapture, setFaceCapture] = useState<VisitorFaceCapture | null>(
    null,
  );
  const [groupMembers, setGroupMembers] = useState<PreRegisteredGroupMember[]>(
    [],
  );
  const [groupNote, setGroupNote] = useState('');
  const [hasAcceptedTerms, setHasAcceptedTerms] = useState(false);
  const [selectedSiteId, setSelectedSiteId] = useState<string>(defaultSite.id);
  const [selectedZoneId, setSelectedZoneId] = useState<string>(
    defaultSite.defaultZoneId,
  );
  const [visit, setVisit] = useState<VisitorVisit | null>(null);
  const [badgePdf, setBadgePdf] = useState<VisitorBadgePdfResult | null>(null);

  const matchingBookings = useMemo(
    () => searchBookings(query),
    // Re-filter whenever bookings or visits change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [query, bookings, visits, searchBookings],
  );

  const isGroupBooking =
    booking !== null &&
    (booking.visitType === 'group' ||
      booking.groupSize > 1 ||
      (booking.groupMembers?.length ?? 0) > 0);

  const updateQuery = (value: string) => {
    setQuery(value);
    setError(null);
  };

  const selectBooking = (candidate: PreRegisteredVisit) => {
    const site = getVisitorSiteById(candidate.siteId);
    const zoneId =
      candidate.zoneId && site.zones.some(z => z.id === candidate.zoneId)
        ? candidate.zoneId
        : site.defaultZoneId;

    setError(null);
    setBooking(candidate);
    setFaceCapture(null);
    setGroupMembers(buildInitialGroupMembers(candidate));
    setGroupNote('');
    setHasAcceptedTerms(false);
    setSelectedSiteId(site.id);
    setSelectedZoneId(zoneId);
    setStep('confirm-info');
  };

  const lookupByValue = (rawValue: string, notFoundMessage: string) => {
    const result = findBooking(rawValue);
    if (result.status === 'already_used') {
      setError('This pre-registered booking has already been checked in.');
      return;
    }
    if (result.status === 'not_found') {
      setError(notFoundMessage);
      return;
    }
    selectBooking(result.booking);
  };

  const submitManualLookup = () => {
    lookupByValue(
      query,
      'No matching pre-registration found. Check your Visitor ID, booking code, name, or phone number.',
    );
  };

  const handleScanQr = (rawQr: string) => {
    const decoded = parsePreRegisteredQr(rawQr);
    if (!decoded) {
      setError(
        'QR code could not be recognised. Hold steady or use Manual Lookup.',
      );
      return;
    }
    lookupByValue(
      decoded,
      `No active pre-registration found for QR code "${decoded}". Try Manual Lookup.`,
    );
  };

  const searchAgain = () => {
    setBooking(null);
    setError(null);
    setStep('scan-lookup');
  };

  const toggleGroupMember = (memberId: string) => {
    setGroupMembers(current =>
      current.map(member =>
        member.id === memberId
          ? { ...member, confirmed: !member.confirmed }
          : member,
      ),
    );
  };

  const useFacePhoto = (capture: VisitorFaceCapture) => {
    setFaceCapture(capture);
    setStep(isGroupBooking ? 'group-details' : 'terms');
  };

  const skipFaceCapture = () => {
    setFaceCapture(null);
    setStep(isGroupBooking ? 'group-details' : 'terms');
  };

  const selectSite = (nextSiteId: string) => {
    const nextSite = getVisitorSiteById(nextSiteId);
    setSelectedSiteId(nextSite.id);
    setSelectedZoneId(nextSite.defaultZoneId);
  };

  const resolvedCoVisitorNames = useMemo(() => {
    if (!isGroupBooking) {
      return [];
    }
    const confirmedNames = groupMembers
      .filter(member => member.confirmed)
      .map(member => member.fullName);
    const trimmedNote = groupNote.trim();
    return trimmedNote ? [...confirmedNames, trimmedNote] : confirmedNames;
  }, [isGroupBooking, groupMembers, groupNote]);

  const completeCheckIn = () => {
    if (!booking || !hasAcceptedTerms) {
      return;
    }
    const site = getVisitorSiteById(selectedSiteId);
    const zone =
      site.zones.find(item => item.id === selectedZoneId) ?? site.zones[0];
    const effectiveGroupSize = isGroupBooking
      ? Math.max(2, booking.groupSize)
      : 1;

    setVisit(
      checkInVisitor({
        ...booking,
        groupSize: effectiveGroupSize,
        coVisitorNames: resolvedCoVisitorNames,
        faceCapture,
        siteId: site.id,
        zoneId: zone.id,
        zoneName: zone.name,
      }),
    );
    setStep('badge');
  };

  const completePrintBadge = (pdf: VisitorBadgePdfResult) => {
    setBadgePdf(pdf);
    setStep('welcome');
  };

  const goBack = () => {
    switch (step) {
      case 'confirm-info':
        return setStep('scan-lookup');
      case 'face-capture':
        return setStep('confirm-info');
      case 'group-details':
        return setStep('face-capture');
      case 'terms':
        return setStep(isGroupBooking ? 'group-details' : 'face-capture');
      case 'site-map':
        return setStep('terms');
      case 'review':
        return setStep('site-map');
      default:
        return onLeave();
    }
  };

  return {
    step,
    setStep,
    goBack,
    query,
    updateQuery,
    error,
    matchingBookings,
    booking,
    isGroupBooking,
    selectBooking,
    submitManualLookup,
    handleScanQr,
    searchAgain,
    faceCapture,
    useFacePhoto,
    skipFaceCapture,
    groupMembers,
    toggleGroupMember,
    groupNote,
    setGroupNote,
    resolvedCoVisitorNames,
    hasAcceptedTerms,
    setHasAcceptedTerms,
    selectedSiteId,
    selectedZoneId,
    selectSite,
    setSelectedZoneId,
    completeCheckIn,
    visit,
    badgePdf,
    completePrintBadge,
  };
}
