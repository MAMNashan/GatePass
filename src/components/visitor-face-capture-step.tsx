import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  CARD_SHADOW,
  COLORS,
  RADIUS,
  SPACING,
  TYPOGRAPHY,
} from '../constants/theme';
import {
  FACE_CAPTURE_GUIDANCE,
  VISITOR_CONFIG,
} from '../constants/visitor-config';
import { useKioskLayout } from '../hooks/use-kiosk-layout';
import { VisitorFaceCapture } from '../types/visitor';
import { formatTime } from '../utils/date-formatter';
import { getInitials } from '../utils/get-initials';
import { AppButton } from './app-button';
import { CustomCard } from './custom-card';
import { Icon, IconName } from './icon';
import { VisitorKioskShell, VisitorStepProgress } from './visitor-kiosk-shell';

const GUIDANCE_ICONS: Record<string, IconName> = {
  accessories: 'user',
  gaze: 'eye',
  framing: 'scanFace',
  stillness: 'clock',
};

interface VisitorFaceCaptureStepProps {
  progress: VisitorStepProgress;
  visitorName: string;
  initialCapture: VisitorFaceCapture | null;
  onUsePhoto: (capture: VisitorFaceCapture) => void;
  onSkip: () => void;
  onBack: () => void;
}

function createMockFaceCapture(now: number = Date.now()): VisitorFaceCapture {
  return {
    id: `face-${now}`,
    capturedAt: now,
    uri: `kiosk://face-capture/${now}`,
  };
}

/**
 * Optional 5-second guided face capture step.
 * Uses a camera-safe kiosk viewfinder that works reliably on simulators and devices,
 * supporting auto-capture countdown, manual Capture Now, Retake, Use Photo, and Skip.
 */
export function VisitorFaceCaptureStep({
  progress,
  visitorName,
  initialCapture,
  onUsePhoto,
  onSkip,
  onBack,
}: VisitorFaceCaptureStepProps) {
  const { isTablet } = useKioskLayout();
  const [capture, setCapture] = useState<VisitorFaceCapture | null>(
    initialCapture,
  );
  const [secondsLeft, setSecondsLeft] = useState<number>(
    VISITOR_CONFIG.FACE_CAPTURE_SECONDS,
  );
  const isPreview = capture !== null;
  const initials = getInitials(visitorName.trim() || 'Visitor');

  const triggerCapture = useCallback(() => {
    setCapture(createMockFaceCapture());
  }, []);

  const handleRetake = useCallback(() => {
    setCapture(null);
    setSecondsLeft(VISITOR_CONFIG.FACE_CAPTURE_SECONDS);
  }, []);

  useEffect(() => {
    if (isPreview) {
      return undefined;
    }

    const interval = setInterval(() => {
      setSecondsLeft(prev => {
        if (prev <= 1) {
          clearInterval(interval);
          setCapture(createMockFaceCapture());
          return 0;
        }
        return prev - 1;
      });
    }, 1_000);

    return () => clearInterval(interval);
  }, [isPreview]);

  const buttonStyle = isTablet ? styles.flex : undefined;

  const footer = isPreview ? (
    <View style={[styles.actions, isTablet && styles.actionsTablet]}>
      <AppButton
        label="Skip"
        variant="ghost"
        onPress={onSkip}
        style={buttonStyle}
      />
      <AppButton
        label="Retake"
        icon="rotateCcw"
        variant="outline"
        onPress={handleRetake}
        style={buttonStyle}
      />
      <AppButton
        label="Use Photo"
        icon="check"
        variant="glass"
        onPress={() => onUsePhoto(capture)}
        style={buttonStyle}
      />
    </View>
  ) : (
    <View style={[styles.actions, isTablet && styles.actionsTablet]}>
      <AppButton
        label="Skip"
        variant="outline"
        onPress={onSkip}
        style={buttonStyle}
      />
      <AppButton
        label="Capture Now"
        icon="camera"
        variant="glass"
        onPress={triggerCapture}
        style={buttonStyle}
      />
    </View>
  );

  return (
    <VisitorKioskShell
      eyebrow="OPTIONAL STEP"
      title={isPreview ? 'Review your photo' : 'Optional face capture'}
      description={
        isPreview
          ? 'Check your captured badge photo below, retake it, or skip to continue without a photo.'
          : 'Add a photo to your visitor badge, or skip this step at any time.'
      }
      progress={progress}
      onBack={onBack}
      footer={footer}
    >
      <View style={[styles.layout, isTablet && styles.layoutTablet]}>
        {/* Camera-safe Kiosk Viewfinder / Captured Preview */}
        <CustomCard
          style={[
            styles.cameraCard,
            isTablet && styles.cardTablet,
            isTablet && styles.cameraColumnTablet,
          ]}
        >
          {isPreview ? (
            <View style={styles.previewFrame} testID="face-capture-preview">
              <View style={styles.capturedAvatarRing}>
                <View style={styles.capturedAvatar}>
                  <Text style={styles.capturedInitials}>{initials}</Text>
                </View>
                <View style={styles.capturedCheck}>
                  <Icon
                    name="check"
                    size={16}
                    color={COLORS.white}
                    strokeWidth={3}
                  />
                </View>
              </View>
              <Text style={styles.previewTitle}>Face photo captured</Text>
              <Text style={styles.previewSub}>
                Captured at {formatTime(capture.capturedAt)} · Ready for your
                visitor badge
              </Text>
            </View>
          ) : (
            <View
              style={styles.viewfinder}
              testID="face-capture-viewfinder"
              accessibilityLiveRegion="polite"
            >
              <View style={styles.ovalFrame}>
                <Icon
                  name="scanFace"
                  size={isTablet ? 64 : 52}
                  color={COLORS.brandAccent}
                  strokeWidth={1.6}
                />
              </View>
              <View style={styles.countdownBlock}>
                <Text style={styles.countdownNumber} testID="face-countdown">
                  {secondsLeft}s
                </Text>
                <Text style={styles.countdownLabel}>
                  Auto-capturing in {secondsLeft}{' '}
                  {secondsLeft === 1 ? 'second' : 'seconds'}
                </Text>
              </View>
            </View>
          )}
        </CustomCard>

        {/* 4 Concise Pre-Capture Guidance Cards */}
        <View style={[styles.guidanceColumn, isTablet && styles.flex]}>
          <Text style={styles.guidanceHeading}>CAPTURE GUIDANCE</Text>
          <View style={styles.guidanceGrid}>
            {FACE_CAPTURE_GUIDANCE.map(({ id, title, subtitle }) => (
              <View key={id} style={styles.guidanceCard}>
                <View style={styles.guidanceIcon}>
                  <Icon
                    name={GUIDANCE_ICONS[id] ?? 'camera'}
                    size={18}
                    color={COLORS.primary}
                  />
                </View>
                <View style={styles.flex}>
                  <Text style={styles.guidanceTitle}>{title}</Text>
                  <Text style={styles.guidanceSubtitle}>{subtitle}</Text>
                </View>
              </View>
            ))}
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
  layout: {
    gap: SPACING.lg,
  },
  layoutTablet: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: SPACING.xl,
  },
  cameraCard: {
    padding: SPACING.lg,
  },
  cardTablet: {
    padding: SPACING.xl,
    borderRadius: RADIUS.xl,
  },
  cameraColumnTablet: {
    flex: 1,
    justifyContent: 'center',
  },
  viewfinder: {
    minHeight: 268,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.brandNavy,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.xl,
    gap: SPACING.lg,
  },
  ovalFrame: {
    width: 148,
    height: 184,
    borderRadius: 74,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: COLORS.brandAccent,
    backgroundColor: COLORS.brandNavySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countdownBlock: {
    alignItems: 'center',
    gap: 2,
  },
  countdownNumber: {
    ...TYPOGRAPHY.title,
    color: COLORS.white,
    fontVariant: ['tabular-nums'],
  },
  countdownLabel: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textOnDarkMuted,
  },
  previewFrame: {
    minHeight: 268,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.xl,
    gap: SPACING.md,
  },
  capturedAvatarRing: {
    width: 120,
    height: 120,
    borderRadius: 60,
    borderWidth: 3,
    borderColor: COLORS.success,
    padding: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  capturedAvatar: {
    width: '100%',
    height: '100%',
    borderRadius: 56,
    backgroundColor: COLORS.brandNavy,
    alignItems: 'center',
    justifyContent: 'center',
  },
  capturedInitials: {
    ...TYPOGRAPHY.display,
    color: COLORS.white,
    letterSpacing: 1,
  },
  capturedCheck: {
    position: 'absolute',
    right: 2,
    bottom: 2,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: COLORS.success,
    borderWidth: 2,
    borderColor: COLORS.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewTitle: {
    ...TYPOGRAPHY.heading,
    color: COLORS.brandNavy,
  },
  previewSub: {
    ...TYPOGRAPHY.caption,
    textAlign: 'center',
  },
  guidanceColumn: {
    gap: SPACING.sm + 2,
    justifyContent: 'center',
  },
  guidanceHeading: {
    ...TYPOGRAPHY.overline,
    color: COLORS.textMuted,
    letterSpacing: 1.2,
    paddingHorizontal: SPACING.xs,
  },
  guidanceGrid: {
    gap: SPACING.sm + 2,
  },
  guidanceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    padding: SPACING.md + 2,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...CARD_SHADOW,
  },
  guidanceIcon: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guidanceTitle: {
    ...TYPOGRAPHY.subheading,
    fontSize: 14,
    color: COLORS.brandNavy,
  },
  guidanceSubtitle: {
    ...TYPOGRAPHY.caption,
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.textSecondary,
  },
  actions: {
    // Primary action on top on phones.
    flexDirection: 'column-reverse',
    gap: SPACING.sm,
  },
  actionsTablet: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
});
