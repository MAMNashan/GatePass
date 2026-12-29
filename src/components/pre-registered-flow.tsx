import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { CUSTOM_HOST } from '../constants/visitor-config';
import { useKioskLayout } from '../hooks/use-kiosk-layout';
import {
  PreRegisteredStep,
  usePreRegisteredFlow,
} from '../hooks/use-pre-registered-flow';
import { PreRegisteredVisit } from '../types/visitor';
import { formatVisitPurpose } from '../utils/visitor-validation';
import { AppButton } from './app-button';
import { CustomCard } from './custom-card';
import { PreRegisteredGroupStep } from './pre-registered-group-step';
import { PreRegisteredScanStep } from './pre-registered-scan-step';
import { VisitorBadgeStep } from './visitor-badge-step';
import { VisitorFaceCaptureStep } from './visitor-face-capture-step';
import { formatVisitType, VisitorInfoRows } from './visitor-info-rows';
import { VisitorKioskShell, VisitorStepProgress } from './visitor-kiosk-shell';
import { VisitorNotice } from './visitor-notice';
import { VisitorReviewStep } from './visitor-review-step';
import { VisitorSiteMapStep } from './visitor-site-map-step';
import { VisitorTermsStep } from './visitor-terms-step';
import { VisitorWelcomeStep } from './visitor-welcome-step';

function getStepProgress(
  step: Exclude<PreRegisteredStep, 'welcome'>,
  isGroup: boolean,
): VisitorStepProgress {
  const total = isGroup ? 8 : 7;
  switch (step) {
    case 'scan-lookup':
      return { current: 1, total, label: 'Scan QR / Lookup' };
    case 'confirm-info':
      return { current: 2, total, label: 'Visitor Information' };
    case 'face-capture':
      return { current: 3, total, label: 'Face Capture (Optional)' };
    case 'group-details':
      return { current: 4, total, label: 'Group Details' };
    case 'terms':
      return { current: isGroup ? 5 : 4, total, label: 'Terms & Conditions' };
    case 'site-map':
      return { current: isGroup ? 6 : 5, total, label: 'Site Information' };
    case 'review':
      return { current: isGroup ? 7 : 6, total, label: 'Review Details' };
    case 'badge':
      return { current: isGroup ? 8 : 7, total, label: 'Registration Badge' };
  }
}

function getMissingBookingFields(booking: PreRegisteredVisit): string[] {
  const missing: string[] = [];
  if (!booking.fullName.trim()) {
    missing.push('Full Name');
  }
  if (!booking.phone.trim()) {
    missing.push('Phone');
  }
  if (!booking.company.trim()) {
    missing.push('Company');
  }
  if (!booking.hostName.trim()) {
    missing.push('Host');
  }
  return missing;
}

/**
 * Complete Pre-registered Visitor flow:
 * Scan QR / Manual Lookup -> Visitor Info -> Optional Face Capture ->
 * Conditional Group Details -> T&C -> 3D Site Map -> Review -> QR Badge PDF -> Welcome!
 */
export function PreRegisteredFlow({ onExit }: { onExit: () => void }) {
  const { isTablet } = useKioskLayout();
  const flow = usePreRegisteredFlow(onExit);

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
        progress={getStepProgress('badge', flow.isGroupBooking)}
        onBadgePrinted={flow.completePrintBadge}
        onDone={onExit}
      />
    ) : null;
  }

  const progress = getStepProgress(flow.step, flow.isGroupBooking);

  if (flow.step === 'scan-lookup') {
    return (
      <PreRegisteredScanStep
        progress={progress}
        query={flow.query}
        onChangeQuery={flow.updateQuery}
        error={flow.error}
        matchingBookings={flow.matchingBookings}
        onScanQr={flow.handleScanQr}
        onSubmitLookup={flow.submitManualLookup}
        onSelectBooking={flow.selectBooking}
        onBack={flow.goBack}
      />
    );
  }

  const { booking } = flow;
  if (!booking) {
    return null;
  }

  switch (flow.step) {
    case 'confirm-info': {
      const missingFields = getMissingBookingFields(booking);
      const buttonStyle = isTablet ? styles.flex : undefined;

      return (
        <VisitorKioskShell
          key="confirm-info"
          title="Pre-registered visitor details"
          description="Confirm your host invitation details below before continuing."
          progress={progress}
          onBack={flow.goBack}
          footer={
            <View style={[styles.actions, isTablet && styles.actionsTablet]}>
              <AppButton
                label="Search Again"
                icon="search"
                variant="outline"
                onPress={flow.searchAgain}
                style={buttonStyle}
              />
              <AppButton
                label="Confirm & Continue"
                icon="check"
                variant="glass"
                disabled={missingFields.length > 0}
                onPress={() => flow.setStep('face-capture')}
                style={buttonStyle}
              />
            </View>
          }
        >
          {missingFields.length > 0 ? (
            <VisitorNotice
              message={`Missing required pre-registration details (${missingFields.join(
                ', ',
              )}). Please ask reception to update this booking.`}
            />
          ) : null}

          <View style={[styles.split, isTablet && styles.splitTablet]}>
            <CustomCard
              style={[
                styles.card,
                isTablet && styles.cardTablet,
                isTablet && styles.column,
              ]}
            >
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>Visitor Information</Text>
                <Text style={styles.bookingCodeText}>
                  {booking.bookingCode}
                </Text>
              </View>
              <VisitorInfoRows
                rows={[
                  { label: 'Booking / Visitor ID', value: booking.bookingCode },
                  { label: 'Full Name', value: booking.fullName },
                  { label: 'Phone', value: booking.phone },
                  { label: 'Email', value: booking.email ?? 'Not provided' },
                  { label: 'Company', value: booking.company },
                ]}
              />
            </CustomCard>

            <CustomCard
              style={[
                styles.card,
                isTablet && styles.cardTablet,
                isTablet && styles.column,
              ]}
            >
              <Text style={styles.sectionTitle}>Scheduled Visit</Text>
              <VisitorInfoRows
                rows={[
                  { label: 'Scheduled Time', value: booking.scheduledTime },
                  { label: 'Host', value: booking.hostName },
                  {
                    label: 'Reason',
                    value: formatVisitPurpose(
                      booking.purpose,
                      booking.customPurpose,
                    ),
                  },
                  { label: 'Visit Type', value: formatVisitType(booking) },
                ]}
              />
            </CustomCard>
          </View>
        </VisitorKioskShell>
      );
    }

    case 'face-capture':
      return (
        <VisitorFaceCaptureStep
          progress={progress}
          visitorName={booking.fullName}
          initialCapture={flow.faceCapture}
          onUsePhoto={flow.useFacePhoto}
          onSkip={flow.skipFaceCapture}
          onBack={flow.goBack}
        />
      );

    case 'group-details':
      return (
        <PreRegisteredGroupStep
          progress={progress}
          booking={booking}
          members={flow.groupMembers}
          groupNote={flow.groupNote}
          onToggleMember={flow.toggleGroupMember}
          onChangeGroupNote={flow.setGroupNote}
          onContinue={() => flow.setStep('terms')}
          onBack={flow.goBack}
        />
      );

    case 'terms':
      return (
        <VisitorTermsStep
          progress={progress}
          hasAccepted={flow.hasAcceptedTerms}
          onChangeAccepted={flow.setHasAcceptedTerms}
          confirmLabel="Continue"
          confirmIcon="check"
          onComplete={() => flow.setStep('site-map')}
          onBack={flow.goBack}
        />
      );

    case 'site-map':
      return (
        <VisitorSiteMapStep
          progress={progress}
          selectedSiteId={flow.selectedSiteId}
          selectedZoneId={flow.selectedZoneId}
          onSelectSite={flow.selectSite}
          onSelectZone={flow.setSelectedZoneId}
          onContinue={() => flow.setStep('review')}
          onBack={flow.goBack}
        />
      );

    case 'review':
      return (
        <VisitorReviewStep
          progress={progress}
          personal={{
            fullName: booking.fullName,
            phone: booking.phone,
            email: booking.email ?? '',
          }}
          visitForm={{
            company: booking.company,
            hostSelection: CUSTOM_HOST,
            customHostName: booking.hostName,
            purpose: booking.purpose,
            customPurpose: booking.customPurpose ?? '',
          }}
          visitType={flow.isGroupBooking ? 'group' : 'individual'}
          groupSize={flow.isGroupBooking ? Math.max(2, booking.groupSize) : 1}
          coVisitorNames={flow.resolvedCoVisitorNames}
          faceCapture={flow.faceCapture}
          selectedSiteId={flow.selectedSiteId}
          selectedZoneId={flow.selectedZoneId}
          bookingCode={booking.bookingCode}
          onConfirm={flow.completeCheckIn}
          onBack={flow.goBack}
        />
      );
  }
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  split: {
    gap: SPACING.lg,
  },
  splitTablet: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.xl,
  },
  column: {
    flex: 1,
  },
  card: {
    gap: SPACING.md,
  },
  cardTablet: {
    padding: SPACING.xl,
    borderRadius: RADIUS.xl,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  sectionTitle: {
    ...TYPOGRAPHY.heading,
    color: COLORS.brandNavy,
  },
  bookingCodeText: {
    ...TYPOGRAPHY.mono,
    color: COLORS.primary,
    letterSpacing: 0.4,
  },
  actions: {
    // Primary action on top on phones.
    flexDirection: 'column-reverse',
    gap: SPACING.sm,
  },
  actionsTablet: {
    flexDirection: 'row',
    gap: SPACING.lg,
  },
});
