import React from 'react';
import {
  NewVisitorStep,
  useNewVisitorFlow,
} from '../hooks/use-new-visitor-flow';
import {
  parseCoVisitorNames,
  parseGroupSize,
} from '../utils/visitor-validation';
import { VisitorBadgeStep } from './visitor-badge-step';
import { VisitorDetailsStep } from './visitor-details-step';
import { VisitorFaceCaptureStep } from './visitor-face-capture-step';
import { formatVisitType } from './visitor-info-rows';
import { VisitorStepProgress } from './visitor-kiosk-shell';
import {
  VisitorOtpStep,
  VisitorPersonalStep,
  VisitorPhoneStep,
  VisitorReturningStep,
} from './visitor-phone-steps';
import { VisitorReviewStep } from './visitor-review-step';
import { VisitorSiteMapStep } from './visitor-site-map-step';
import { VisitorTermsStep } from './visitor-terms-step';
import { VisitorTypeStep } from './visitor-type-step';
import { VisitorWelcomeStep } from './visitor-welcome-step';

const TOTAL_STEPS = 8;

const STEP_META: Record<
  Exclude<NewVisitorStep, 'welcome'>,
  VisitorStepProgress
> = {
  'visit-type': { current: 1, total: TOTAL_STEPS, label: 'Visit Type' },
  phone: { current: 2, total: TOTAL_STEPS, label: 'Mobile Lookup' },
  returning: { current: 2, total: TOTAL_STEPS, label: 'Returning Profile' },
  otp: { current: 2, total: TOTAL_STEPS, label: 'Mobile Verification' },
  personal: { current: 2, total: TOTAL_STEPS, label: 'Personal Details' },
  details: { current: 3, total: TOTAL_STEPS, label: 'Visit Information' },
  'face-capture': {
    current: 4,
    total: TOTAL_STEPS,
    label: 'Face Capture (Optional)',
  },
  terms: { current: 5, total: TOTAL_STEPS, label: 'Terms & Conditions' },
  'site-map': { current: 6, total: TOTAL_STEPS, label: 'Site Information' },
  review: { current: 7, total: TOTAL_STEPS, label: 'Review Details' },
  badge: { current: 8, total: TOTAL_STEPS, label: 'Registration Badge' },
};

interface NewVisitorFlowProps {
  /** Returns to the kiosk hub; everything entered is discarded. */
  onExit: () => void;
}

export function NewVisitorFlow({ onExit }: NewVisitorFlowProps) {
  const flow = useNewVisitorFlow(onExit);

  if (flow.step === 'welcome') {
    return flow.visit ? (
      <VisitorWelcomeStep
        hostName={flow.visit.hostName}
        badgePdf={flow.badgePdf}
        onReturnHome={onExit}
      />
    ) : null;
  }

  if (flow.step === 'badge') {
    return flow.visit ? (
      <VisitorBadgeStep
        visit={flow.visit}
        progress={STEP_META.badge}
        onBadgePrinted={flow.completePrintBadge}
        onDone={onExit}
      />
    ) : null;
  }

  const shellProps = {
    progress: STEP_META[flow.step],
    onBack: flow.goBack,
  };

  const parsedSize =
    flow.visitType === 'group' ? parseGroupSize(flow.groupSize) ?? 2 : 1;
  const visitTypeLabel = formatVisitType({
    visitType: flow.visitType ?? 'individual',
    groupSize: parsedSize,
  });

  switch (flow.step) {
    case 'visit-type':
      return (
        <VisitorTypeStep
          {...shellProps}
          visitType={flow.visitType}
          onSelectType={flow.setVisitType}
          groupSize={flow.groupSize}
          onChangeGroupSize={flow.setGroupSize}
          coVisitorNames={flow.coVisitorNamesInput}
          onChangeCoVisitorNames={flow.setCoVisitorNamesInput}
          onContinue={() => flow.setStep('phone')}
        />
      );
    case 'phone':
      return (
        <VisitorPhoneStep
          {...shellProps}
          phone={flow.phoneInput}
          onChangePhone={flow.updatePhone}
          error={flow.phoneError}
          onContinue={flow.submitPhone}
        />
      );
    case 'returning':
      return flow.profile ? (
        <VisitorReturningStep
          {...shellProps}
          profile={flow.profile}
          personal={flow.personal}
          isCurrentlyOnSite={flow.isCurrentlyOnSite}
          onChangePersonal={flow.updatePersonal}
          onContinue={flow.submitPersonal}
        />
      ) : null;
    case 'otp':
      return (
        <VisitorOtpStep
          {...shellProps}
          phone={flow.lookedUpPhone}
          code={flow.otp}
          onChangeCode={flow.updateOtp}
          error={flow.otpError}
          onVerify={flow.submitOtp}
        />
      );
    case 'personal':
      return (
        <VisitorPersonalStep
          {...shellProps}
          personal={flow.personal}
          onChangePersonal={flow.updatePersonal}
          groupLabel={flow.visitType === 'group' ? visitTypeLabel : null}
          onContinue={flow.submitPersonal}
        />
      );
    case 'details':
      return (
        <VisitorDetailsStep
          {...shellProps}
          personal={flow.personal}
          visitTypeLabel={visitTypeLabel}
          form={flow.visitForm}
          onChange={flow.updateVisitForm}
          onContinue={() => flow.setStep('face-capture')}
        />
      );
    case 'face-capture':
      return (
        <VisitorFaceCaptureStep
          {...shellProps}
          visitorName={flow.personal.fullName}
          initialCapture={flow.faceCapture}
          onUsePhoto={flow.useFacePhoto}
          onSkip={flow.skipFaceCapture}
        />
      );
    case 'terms':
      return (
        <VisitorTermsStep
          {...shellProps}
          hasAccepted={flow.hasAcceptedTerms}
          onChangeAccepted={flow.setHasAcceptedTerms}
          confirmLabel="Continue"
          confirmIcon="check"
          onComplete={() => flow.setStep('site-map')}
        />
      );
    case 'site-map':
      return (
        <VisitorSiteMapStep
          {...shellProps}
          selectedSiteId={flow.selectedSiteId}
          selectedZoneId={flow.selectedZoneId}
          onSelectSite={flow.selectSite}
          onSelectZone={flow.setSelectedZoneId}
          onContinue={() => flow.setStep('review')}
        />
      );
    case 'review':
      return (
        <VisitorReviewStep
          {...shellProps}
          personal={flow.personal}
          visitForm={flow.visitForm}
          visitType={flow.visitType ?? 'individual'}
          groupSize={parsedSize}
          coVisitorNames={
            flow.visitType === 'group'
              ? parseCoVisitorNames(flow.coVisitorNamesInput)
              : []
          }
          faceCapture={flow.faceCapture}
          selectedSiteId={flow.selectedSiteId}
          selectedZoneId={flow.selectedZoneId}
          onConfirm={flow.completeCheckIn}
        />
      );
  }
}
