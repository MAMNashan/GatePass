import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { getVisitorSiteById } from '../constants/visitor-config';
import { useKioskLayout } from '../hooks/use-kiosk-layout';
import {
  VisitorFaceCapture,
  VisitorPersonalForm,
  VisitorVisitForm,
  VisitType,
} from '../types/visitor';
import { formatTime } from '../utils/date-formatter';
import { getInitials } from '../utils/get-initials';
import {
  formatVisitPurpose,
  resolveHostName,
} from '../utils/visitor-validation';
import { AppButton } from './app-button';
import { CustomCard } from './custom-card';
import { Icon } from './icon';
import { formatVisitType, VisitorInfoRows } from './visitor-info-rows';
import { VisitorKioskShell, VisitorStepProgress } from './visitor-kiosk-shell';

interface VisitorReviewStepProps {
  progress: VisitorStepProgress;
  personal: VisitorPersonalForm;
  visitForm: VisitorVisitForm;
  visitType: VisitType;
  groupSize: number;
  coVisitorNames: string[];
  faceCapture: VisitorFaceCapture | null;
  selectedSiteId: string;
  selectedZoneId: string;
  bookingCode?: string | null;
  onConfirm: () => void;
  onBack: () => void;
}

export function VisitorReviewStep({
  progress,
  personal,
  visitForm,
  visitType,
  groupSize,
  coVisitorNames,
  faceCapture,
  selectedSiteId,
  selectedZoneId,
  bookingCode,
  onConfirm,
  onBack,
}: VisitorReviewStepProps) {
  const { isTablet } = useKioskLayout();
  const initials = getInitials(personal.fullName.trim() || 'Visitor');
  const hostName = resolveHostName(visitForm);
  const reasonLabel = formatVisitPurpose(
    visitForm.purpose,
    visitForm.customPurpose,
  );
  const site = getVisitorSiteById(selectedSiteId);
  const zone =
    site.zones.find(item => item.id === selectedZoneId) ?? site.zones[0];

  return (
    <VisitorKioskShell
      title="Review your details"
      description="Confirm your personal, visit, and site destination details before generating your badge."
      progress={progress}
      onBack={onBack}
      footer={
        <AppButton
          label="Sign In & Generate Badge"
          icon="qr"
          variant="glass"
          onPress={onConfirm}
        />
      }
    >
      <View style={[styles.columns, isTablet && styles.columnsTablet]}>
        {/* Personal Information + Optional Face Thumbnail */}
        <CustomCard
          style={[
            styles.card,
            isTablet && styles.cardTablet,
            isTablet && styles.column,
          ]}
        >
          <Text style={styles.sectionEyebrow}>PERSONAL INFORMATION</Text>
          {faceCapture ? (
            <View style={styles.faceSummaryRow} testID="review-face-thumbnail">
              <View style={styles.faceThumb}>
                <Text style={styles.faceThumbInitials}>{initials}</Text>
                <View style={styles.faceThumbBadge}>
                  <Icon
                    name="check"
                    size={11}
                    color={COLORS.white}
                    strokeWidth={3}
                  />
                </View>
              </View>
              <View style={styles.faceMeta}>
                <Text style={styles.faceTitle}>Badge photo attached</Text>
                <Text style={styles.faceSub}>
                  Captured at {formatTime(faceCapture.capturedAt)}
                </Text>
              </View>
            </View>
          ) : (
            <View style={styles.faceSkippedRow}>
              <Icon name="camera" size={16} color={COLORS.textMuted} />
              <Text style={styles.faceSkippedText}>
                Face photo not provided (skipped)
              </Text>
            </View>
          )}

          <VisitorInfoRows
            rows={[
              { label: 'Full name', value: personal.fullName.trim() },
              { label: 'Phone', value: personal.phone.trim() },
              {
                label: 'Email',
                value: personal.email.trim() || 'Not provided',
              },
            ]}
          />
        </CustomCard>

        {/* Visit & Site Details */}
        <CustomCard
          style={[
            styles.card,
            isTablet && styles.cardTablet,
            isTablet && styles.column,
          ]}
        >
          <Text style={styles.sectionEyebrow}>VISIT & SITE DETAILS</Text>
          <VisitorInfoRows
            rows={[
              ...(bookingCode
                ? [{ label: 'Pre-registration ID', value: bookingCode }]
                : []),
              { label: 'Site', value: `${site.id} · ${site.name}` },
              { label: 'Destination zone', value: zone.name },
              { label: 'Company', value: visitForm.company.trim() },
              { label: 'Host', value: hostName },
              { label: 'Reason', value: reasonLabel },
              {
                label: 'Visit type',
                value: formatVisitType({ visitType, groupSize }),
              },
              ...(coVisitorNames.length > 0
                ? [
                    {
                      label: 'Co-visitors',
                      value: coVisitorNames.join(', '),
                    },
                  ]
                : []),
            ]}
          />
        </CustomCard>
      </View>
    </VisitorKioskShell>
  );
}

const styles = StyleSheet.create({
  columns: {
    gap: SPACING.lg,
  },
  columnsTablet: {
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
  sectionEyebrow: {
    ...TYPOGRAPHY.overline,
    color: COLORS.primary,
    letterSpacing: 1.2,
  },
  faceSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  faceThumb: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: COLORS.brandNavy,
    borderWidth: 2,
    borderColor: COLORS.success,
    alignItems: 'center',
    justifyContent: 'center',
  },
  faceThumbInitials: {
    ...TYPOGRAPHY.heading,
    color: COLORS.white,
  },
  faceThumbBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: COLORS.success,
    borderWidth: 1.5,
    borderColor: COLORS.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  faceMeta: {
    flex: 1,
    gap: 2,
  },
  faceTitle: {
    ...TYPOGRAPHY.subheading,
    color: COLORS.brandNavy,
  },
  faceSub: {
    ...TYPOGRAPHY.caption,
  },
  faceSkippedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  faceSkippedText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
});
