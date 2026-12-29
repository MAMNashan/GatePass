import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import {
  CARD_SHADOW,
  COLORS,
  RADIUS,
  SPACING,
  TYPOGRAPHY,
} from '../constants/theme';
import { useKioskLayout } from '../hooks/use-kiosk-layout';
import { downloadOrShareVisitorBadgePdf } from '../services/visitor-badge-pdf';
import { createVisitorBadgeQr } from '../services/visitor-service';
import { VisitorBadgePdfResult, VisitorVisit } from '../types/visitor';
import { formatDateTime } from '../utils/date-formatter';
import { getInitials } from '../utils/get-initials';
import { formatVisitPurpose } from '../utils/visitor-validation';
import { AppButton } from './app-button';
import { Icon } from './icon';
import { formatVisitType, VisitorInfoRows } from './visitor-info-rows';
import { VisitorKioskShell, VisitorStepProgress } from './visitor-kiosk-shell';
import { VisitorNotice } from './visitor-notice';

interface VisitorBadgeStepProps {
  visit: VisitorVisit;
  progress?: VisitorStepProgress;
  /** Called after generating/downloading the PDF badge (e.g. to advance to Welcome). */
  onBadgePrinted?: (pdf: VisitorBadgePdfResult) => void;
  onDone: () => void;
}

export function VisitorBadgeStep({
  visit,
  progress,
  onBadgePrinted,
  onDone,
}: VisitorBadgeStepProps) {
  const { isTablet } = useKioskLayout();
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [badgeActionFeedback, setBadgeActionFeedback] = useState<string | null>(
    null,
  );
  const buttonStyle = isTablet ? styles.flex : undefined;
  const qrValue = createVisitorBadgeQr(visit);
  const initials = getInitials(visit.fullName);
  const reasonLabel = formatVisitPurpose(visit.purpose, visit.customPurpose);

  const handlePrintBadge = async () => {
    if (isExportingPdf) {
      return;
    }
    setIsExportingPdf(true);
    try {
      const pdfResult = await downloadOrShareVisitorBadgePdf(visit);
      if (onBadgePrinted) {
        onBadgePrinted(pdfResult);
      } else {
        setBadgeActionFeedback(pdfResult.summaryMessage);
      }
    } finally {
      setIsExportingPdf(false);
    }
  };

  return (
    <VisitorKioskShell
      title="Your visitor badge is ready"
      description={`Host ${visit.hostName} has been notified. Save or print your Badge PDF and present this Registration QR Code on site.`}
      progress={progress}
      onBack={onDone}
      hideBack
      footer={
        <View style={[styles.actions, isTablet && styles.actionsTablet]}>
          <AppButton
            label="Done"
            icon="check"
            variant={onBadgePrinted ? 'outline' : 'glass'}
            onPress={onDone}
            style={buttonStyle}
          />
          <AppButton
            label="Print Badge"
            icon="printer"
            variant={onBadgePrinted ? 'glass' : 'outline'}
            loading={isExportingPdf}
            onPress={handlePrintBadge}
            style={buttonStyle}
          />
        </View>
      }
    >
      {badgeActionFeedback ? (
        <VisitorNotice message={badgeActionFeedback} />
      ) : null}

      <View style={styles.badge} testID="visitor-badge">
        <View style={styles.banner}>
          <View style={styles.bannerLeft}>
            <Text style={styles.bannerEyebrow}>REGISTRATION QR BADGE</Text>
            <Text style={styles.bannerSite}>{visit.siteId}</Text>
          </View>
          <View style={styles.checkedInMark}>
            <Icon
              name="check"
              size={15}
              color={COLORS.brandGreen}
              strokeWidth={3}
            />
            <Text style={styles.checkedInText}>Checked In</Text>
          </View>
        </View>

        <View style={[styles.body, isTablet && styles.bodyTablet]}>
          <View style={styles.qrBlock}>
            <View
              accessible
              accessibilityRole="image"
              accessibilityLabel={`Registration QR code for visitor pass ${visit.passId}`}
              style={styles.qrFrame}
            >
              <QRCode
                value={qrValue}
                size={isTablet ? 216 : 176}
                backgroundColor={COLORS.white}
                color={COLORS.brandNavy}
                ecl="M"
              />
            </View>
            <View style={styles.passIdBlock}>
              <Text style={styles.passIdLabel}>PASS ID</Text>
              <Text selectable style={styles.passId}>
                {visit.passId}
              </Text>
            </View>
          </View>

          <View style={isTablet && styles.flex}>
            <View style={styles.identityRow}>
              {visit.faceCapture ? (
                <View style={styles.badgeAvatar} testID="badge-face-thumbnail">
                  <Text style={styles.badgeAvatarText}>{initials}</Text>
                </View>
              ) : null}
              <View style={styles.flex}>
                <Text style={styles.name}>{visit.fullName}</Text>
                <Text style={styles.company}>{visit.company}</Text>
              </View>
            </View>

            <VisitorInfoRows
              rows={[
                { label: 'Site', value: visit.siteId },
                ...(visit.zoneName
                  ? [{ label: 'Zone', value: visit.zoneName }]
                  : []),
                { label: 'Host', value: visit.hostName },
                { label: 'Reason', value: reasonLabel },
                { label: 'Visit type', value: formatVisitType(visit) },
                ...(visit.coVisitorNames.length > 0
                  ? [
                      {
                        label: 'Co-visitors',
                        value: visit.coVisitorNames.join(', '),
                      },
                    ]
                  : []),
                ...(visit.bookingCode
                  ? [{ label: 'Booking', value: visit.bookingCode }]
                  : []),
                {
                  label: 'Checked in',
                  value: formatDateTime(visit.checkedInAt),
                },
              ]}
            />
          </View>
        </View>
      </View>
    </VisitorKioskShell>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  actions: {
    // Keeps primary CTA on top on phones.
    flexDirection: 'column-reverse',
    gap: SPACING.sm,
  },
  actionsTablet: {
    flexDirection: 'row',
    gap: SPACING.lg,
  },
  badge: {
    borderRadius: RADIUS.xl,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
    ...CARD_SHADOW,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.lg,
    backgroundColor: COLORS.brandNavy,
  },
  bannerLeft: {
    gap: 2,
  },
  bannerEyebrow: {
    ...TYPOGRAPHY.overline,
    color: COLORS.brandAccent,
    letterSpacing: 1.8,
  },
  bannerSite: {
    ...TYPOGRAPHY.heading,
    color: COLORS.textOnDark,
  },
  checkedInMark: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 2,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.brandGreenTint,
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.3)',
  },
  checkedInText: {
    ...TYPOGRAPHY.label,
    color: COLORS.brandGreen,
    fontWeight: '700',
  },
  body: {
    gap: SPACING.xl,
    padding: SPACING.xl,
  },
  bodyTablet: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xxl,
    padding: SPACING.xxl,
  },
  qrBlock: {
    alignItems: 'center',
    gap: SPACING.md,
  },
  qrFrame: {
    padding: SPACING.md + 2,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    ...CARD_SHADOW,
  },
  passIdBlock: {
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.xs + 3,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  passIdLabel: {
    ...TYPOGRAPHY.overline,
    fontSize: 10,
    color: COLORS.textMuted,
  },
  passId: {
    ...TYPOGRAPHY.identifier,
    color: COLORS.brandNavy,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    marginBottom: SPACING.sm,
  },
  badgeAvatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: COLORS.brandNavy,
    borderWidth: 2,
    borderColor: COLORS.success,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeAvatarText: {
    ...TYPOGRAPHY.heading,
    color: COLORS.white,
  },
  name: {
    ...TYPOGRAPHY.title,
    color: COLORS.brandNavy,
  },
  company: {
    ...TYPOGRAPHY.body,
  },
});
