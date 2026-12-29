import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  CARD_SHADOW,
  COLORS,
  RADIUS,
  SPACING,
  SURFACES,
  TYPOGRAPHY,
} from '../constants/theme';
import { VISITOR_CONFIG } from '../constants/visitor-config';
import { useKioskLayout } from '../hooks/use-kiosk-layout';
import { VisitorBadgePdfResult } from '../types/visitor';
import { AppButton } from './app-button';
import { Icon } from './icon';
import { VisitorKioskShell } from './visitor-kiosk-shell';

interface VisitorWelcomeStepProps {
  hostName: string;
  badgePdf?: VisitorBadgePdfResult | null;
  onReturnHome: () => void;
}

/**
 * Post-badge Welcome confirmation screen with 3 next steps, a 5-second
 * auto-return countdown, and an immediate "Back to home" button.
 */
export function VisitorWelcomeStep({
  hostName,
  badgePdf,
  onReturnHome,
}: VisitorWelcomeStepProps) {
  const { isTablet } = useKioskLayout();
  const [secondsLeft, setSecondsLeft] = useState<number>(
    VISITOR_CONFIG.WELCOME_COUNTDOWN_SECONDS,
  );
  const hasReturnedRef = useRef(false);
  const onReturnHomeRef = useRef(onReturnHome);
  onReturnHomeRef.current = onReturnHome;

  const triggerReturnHome = () => {
    if (hasReturnedRef.current) {
      return;
    }
    hasReturnedRef.current = true;
    onReturnHomeRef.current();
  };

  useEffect(() => {
    const interval = setInterval(() => {
      setSecondsLeft(prev => {
        if (prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1_000);

    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (secondsLeft === 0) {
      triggerReturnHome();
    }
  }, [secondsLeft]);

  const nextSteps = [
    {
      number: '1',
      title: 'Collect your badge',
      description: 'Save or pick up your printed badge.',
    },
    {
      number: '2',
      title: 'Wear it visibly',
      description: 'Keep your badge on show for your whole visit.',
    },
    {
      number: '3',
      title: 'Meet your host',
      description: `${hostName} has been notified you’re here.`,
    },
  ] as const;

  return (
    <VisitorKioskShell
      onBack={triggerReturnHome}
      hideBack
      footer={
        <AppButton
          label="Back to home"
          variant="glass"
          onPress={triggerReturnHome}
        />
      }
    >
      <View style={[styles.hero, isTablet && styles.heroTablet]}>
        <View style={styles.checkBadge}>
          <Icon name="check" size={34} color={COLORS.white} strokeWidth={3} />
        </View>
        <Text
          accessibilityRole="header"
          style={[styles.heading, isTablet && styles.headingTablet]}
        >
          Welcome!
        </Text>
        <Text style={[styles.subtitle, isTablet && styles.subtitleTablet]}>
          Your visitor badge has been generated / downloaded. Please collect it
          and proceed to site.
        </Text>
        {badgePdf ? (
          <View style={styles.pdfSavedRow} testID="welcome-pdf-confirmation">
            <Icon name="printer" size={15} color={COLORS.primary} />
            <Text style={styles.pdfSavedText}>{badgePdf.fileName}</Text>
          </View>
        ) : null}
      </View>

      <View style={[styles.stepsCard, isTablet && styles.stepsCardTablet]}>
        <Text style={styles.stepsHeading}>Next Steps</Text>
        <View style={[styles.stepsGrid, isTablet && styles.stepsGridTablet]}>
          {nextSteps.map(({ number, title, description }) => (
            <View
              key={number}
              style={[styles.stepItem, isTablet && styles.stepItemTablet]}
            >
              <View style={styles.stepCircle}>
                <Text style={styles.stepNumber}>{number}</Text>
              </View>
              <View style={isTablet ? styles.stepCopyTablet : styles.flex}>
                <Text
                  style={[styles.stepTitle, isTablet && styles.stepTitleTablet]}
                >
                  {title}
                </Text>
                <Text
                  style={[
                    styles.stepDescription,
                    isTablet && styles.stepDescriptionTablet,
                  ]}
                >
                  {description}
                </Text>
              </View>
            </View>
          ))}
        </View>
      </View>

      <Text
        accessibilityLiveRegion="polite"
        style={styles.countdownText}
        testID="welcome-countdown"
      >
        Returning to the home screen in {secondsLeft}{' '}
        {secondsLeft === 1 ? 'second' : 'seconds'}
      </Text>
    </VisitorKioskShell>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  hero: {
    alignItems: 'center',
    gap: SPACING.md,
    paddingTop: SPACING.xs,
  },
  heroTablet: {
    gap: SPACING.md + 2,
    paddingTop: SPACING.md,
  },
  checkBadge: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: COLORS.success,
    alignItems: 'center',
    justifyContent: 'center',
    ...CARD_SHADOW,
  },
  heading: {
    ...TYPOGRAPHY.display,
    fontSize: 32,
    lineHeight: 38,
    color: COLORS.brandNavy,
    textAlign: 'center',
  },
  headingTablet: {
    fontSize: 40,
    lineHeight: 46,
  },
  subtitle: {
    ...TYPOGRAPHY.body,
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    maxWidth: 520,
  },
  subtitleTablet: {
    fontSize: 17,
    lineHeight: 25,
  },
  pdfSavedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs + 2,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 2,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
  },
  pdfSavedText: {
    ...TYPOGRAPHY.mono,
    fontSize: 12,
    color: COLORS.primaryPressed,
  },
  stepsCard: {
    ...SURFACES.card,
    padding: SPACING.lg + 2,
    gap: SPACING.lg,
    borderRadius: RADIUS.lg + 2,
  },
  stepsCardTablet: {
    padding: SPACING.xl + 4,
    borderRadius: RADIUS.xl,
    gap: SPACING.xl,
  },
  stepsHeading: {
    ...TYPOGRAPHY.heading,
    color: COLORS.brandNavy,
    textAlign: 'center',
  },
  stepsGrid: {
    gap: SPACING.lg,
  },
  stepsGridTablet: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.xl,
  },
  stepItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
  },
  stepItemTablet: {
    flex: 1,
    flexDirection: 'column',
    alignItems: 'center',
    gap: SPACING.md,
  },
  stepCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumber: {
    ...TYPOGRAPHY.heading,
    color: COLORS.primary,
    fontVariant: ['tabular-nums'],
  },
  stepCopyTablet: {
    alignItems: 'center',
    gap: SPACING.xs,
  },
  stepTitle: {
    ...TYPOGRAPHY.subheading,
    color: COLORS.brandNavy,
  },
  stepTitleTablet: {
    textAlign: 'center',
    fontSize: 16,
  },
  stepDescription: {
    ...TYPOGRAPHY.body,
    fontSize: 14,
    lineHeight: 20,
  },
  stepDescriptionTablet: {
    textAlign: 'center',
  },
  countdownText: {
    ...TYPOGRAPHY.label,
    color: COLORS.textMuted,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
});
