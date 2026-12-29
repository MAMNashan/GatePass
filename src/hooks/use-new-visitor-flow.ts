import { useState } from 'react';
import { APP_CONFIG } from '../constants/config';
import {
  getVisitorSiteById,
  VISITOR_CONFIG,
} from '../constants/visitor-config';
import {
  checkInVisitor,
  findVisitorProfile,
  isVisitorOnSite,
  verifyVisitorOtp,
} from '../services/visitor-service';
import {
  VisitorBadgePdfResult,
  VisitorFaceCapture,
  VisitorPersonalForm,
  VisitorProfile,
  VisitorVisit,
  VisitorVisitForm,
  VisitType,
} from '../types/visitor';
import {
  normalizePhone,
  parseCoVisitorNames,
  parseGroupSize,
  resolveHostName,
  validatePersonalDetails,
  validateVisitDetails,
} from '../utils/visitor-validation';

export type NewVisitorStep =
  | 'visit-type'
  | 'phone'
  | 'returning'
  | 'otp'
  | 'personal'
  | 'details'
  | 'face-capture'
  | 'terms'
  | 'site-map'
  | 'review'
  | 'badge'
  | 'welcome';

const EMPTY_PERSONAL: VisitorPersonalForm = {
  fullName: '',
  phone: '',
  email: '',
};

const EMPTY_VISIT_FORM: VisitorVisitForm = {
  company: '',
  hostSelection: null,
  customHostName: '',
  purpose: null,
  customPurpose: '',
};

/** Manages all step state and validation for the complete New Visitor flow. */
export function useNewVisitorFlow(onLeave: () => void) {
  const defaultSite = getVisitorSiteById(APP_CONFIG.CURRENT_SITE_ID);

  const [step, setStep] = useState<NewVisitorStep>('visit-type');
  const [visitType, setVisitType] = useState<VisitType | null>(null);
  const [groupSize, setGroupSize] = useState<string>(
    String(VISITOR_CONFIG.MIN_GROUP_SIZE),
  );
  const [coVisitorNamesInput, setCoVisitorNamesInput] = useState('');

  const [phoneInput, setPhoneInput] = useState('');
  const [phoneError, setPhoneError] = useState<string | null>(null);
  /** The number last looked up, normalized as E.164. */
  const [lookedUpPhone, setLookedUpPhone] = useState('');
  const [profile, setProfile] = useState<VisitorProfile | null>(null);
  const [isCurrentlyOnSite, setIsCurrentlyOnSite] = useState(false);
  const [isVerified, setIsVerified] = useState(false);

  const [otp, setOtp] = useState('');
  const [otpError, setOtpError] = useState<string | null>(null);

  const [personal, setPersonal] = useState<VisitorPersonalForm>(EMPTY_PERSONAL);
  const [visitForm, setVisitForm] =
    useState<VisitorVisitForm>(EMPTY_VISIT_FORM);
  const [faceCapture, setFaceCapture] = useState<VisitorFaceCapture | null>(
    null,
  );
  const [hasAcceptedTerms, setHasAcceptedTerms] = useState(false);

  const [selectedSiteId, setSelectedSiteId] = useState<string>(defaultSite.id);
  const [selectedZoneId, setSelectedZoneId] = useState<string>(
    defaultSite.defaultZoneId,
  );

  const [visit, setVisit] = useState<VisitorVisit | null>(null);
  const [badgePdf, setBadgePdf] = useState<VisitorBadgePdfResult | null>(null);

  const updatePhone = (value: string) => {
    setPhoneInput(value);
    setPhoneError(null);
  };

  const submitPhone = () => {
    const nextPhone = normalizePhone(phoneInput);
    if (!nextPhone) {
      setPhoneError(
        'Enter a valid mobile number (e.g. 077 123 4567 or +1 415 555 2671).',
      );
      return;
    }

    const savedProfile = findVisitorProfile(nextPhone);
    const activeOnSite = isVisitorOnSite(nextPhone);
    const isSameNumber = nextPhone === lookedUpPhone;

    if (!isSameNumber) {
      // Never carry one visitor's details over to another number.
      setLookedUpPhone(nextPhone);
      setIsVerified(false);
      setFaceCapture(null);
      setHasAcceptedTerms(false);

      if (savedProfile) {
        setPersonal({
          fullName: savedProfile.fullName,
          phone: savedProfile.phone,
          email: savedProfile.email ?? '',
        });
        setVisitForm({
          ...EMPTY_VISIT_FORM,
          company: savedProfile.company,
        });
      } else {
        setPersonal({
          fullName: '',
          phone: nextPhone,
          email: '',
        });
        setVisitForm(EMPTY_VISIT_FORM);
      }
    }

    setOtp('');
    setOtpError(null);
    setProfile(savedProfile);
    setIsCurrentlyOnSite(activeOnSite);

    if (savedProfile) {
      setStep('returning');
    } else {
      setStep(isSameNumber && isVerified ? 'personal' : 'otp');
    }
  };

  const updatePersonal = (changes: Partial<VisitorPersonalForm>) => {
    setPersonal(current => {
      const next = { ...current, ...changes };
      if (changes.phone !== undefined) {
        const normalized = normalizePhone(changes.phone);
        setIsCurrentlyOnSite(normalized ? isVisitorOnSite(normalized) : false);
      }
      return next;
    });
  };

  const submitPersonal = () => {
    const errors = validatePersonalDetails(personal);
    if (Object.keys(errors).length > 0) {
      return;
    }
    const normalized = normalizePhone(personal.phone);
    if (!normalized) {
      return;
    }
    setPersonal(current => ({ ...current, phone: normalized }));
    setStep('details');
  };

  const updateOtp = (value: string) => {
    setOtp(value);
    setOtpError(null);
  };

  const submitOtp = () => {
    if (otp.length !== 6) {
      setOtpError('Enter the 6-digit verification code to continue.');
      return;
    }
    if (!verifyVisitorOtp(otp)) {
      setOtpError('Incorrect verification code. Use demo code 123456.');
      return;
    }
    setIsVerified(true);
    setStep('personal');
  };

  const updateVisitForm = (changes: Partial<VisitorVisitForm>) =>
    setVisitForm(current => ({ ...current, ...changes }));

  const useFacePhoto = (capture: VisitorFaceCapture) => {
    setFaceCapture(capture);
    setStep('terms');
  };

  const skipFaceCapture = () => {
    setFaceCapture(null);
    setStep('terms');
  };

  const selectSite = (nextSiteId: string) => {
    const nextSite = getVisitorSiteById(nextSiteId);
    setSelectedSiteId(nextSite.id);
    setSelectedZoneId(nextSite.defaultZoneId);
  };

  const completeCheckIn = () => {
    const isGroup = visitType === 'group';
    const partySize = isGroup ? parseGroupSize(groupSize) : 1;
    const normalizedPhone = normalizePhone(personal.phone);
    const hasPersonalErrors =
      Object.keys(validatePersonalDetails(personal)).length > 0;
    const hasVisitErrors =
      Object.keys(validateVisitDetails(visitForm)).length > 0;

    if (
      !visitType ||
      !partySize ||
      !normalizedPhone ||
      !visitForm.purpose ||
      hasPersonalErrors ||
      hasVisitErrors ||
      !hasAcceptedTerms
    ) {
      return;
    }

    const site = getVisitorSiteById(selectedSiteId);
    const zone =
      site.zones.find(item => item.id === selectedZoneId) ?? site.zones[0];

    setVisit(
      checkInVisitor({
        phone: normalizedPhone,
        fullName: personal.fullName.trim(),
        company: visitForm.company.trim(),
        email: personal.email.trim() || null,
        hostName: resolveHostName(visitForm),
        purpose: visitForm.purpose,
        customPurpose:
          visitForm.purpose === 'Other'
            ? visitForm.customPurpose.trim() || null
            : null,
        visitType,
        groupSize: partySize,
        coVisitorNames: isGroup ? parseCoVisitorNames(coVisitorNamesInput) : [],
        faceCapture,
        siteId: site.id,
        zoneId: zone.id,
        zoneName: zone.name,
        bookingCode: null,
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
      case 'phone':
        return setStep('visit-type');
      case 'returning':
      case 'otp':
        return setStep('phone');
      case 'personal':
        return setStep('phone');
      case 'details':
        return setStep(profile ? 'returning' : 'personal');
      case 'face-capture':
        return setStep('details');
      case 'terms':
        return setStep('face-capture');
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
    visitType,
    setVisitType,
    groupSize,
    setGroupSize,
    coVisitorNamesInput,
    setCoVisitorNamesInput,
    phoneInput,
    updatePhone,
    phoneError,
    submitPhone,
    lookedUpPhone,
    profile,
    isCurrentlyOnSite,
    otp,
    updateOtp,
    otpError,
    submitOtp,
    personal,
    updatePersonal,
    submitPersonal,
    visitForm,
    updateVisitForm,
    faceCapture,
    useFacePhoto,
    skipFaceCapture,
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
