import React from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { AppButton } from '../components/app-button';
import { GatePassWordmark } from '../components/gate-pass-logo';
import { Icon } from '../components/icon';
import {
  CARD_SHADOW,
  COLORS,
  RADIUS,
  SPACING,
  TYPOGRAPHY,
} from '../constants/theme';
import { useOnboardingAnimation } from '../hooks/use-onboarding-animation';

const HALO_SIZE = 232;
const RING_SIZE = 176;
const CORE_SIZE = 120;

interface OnboardingScreenProps {
  onContinue: () => void;
}

export function OnboardingScreen({ onContinue }: OnboardingScreenProps) {
  const { brandStyle, heroStyle, copyStyle, ctaStyle, rippleStyle } =
    useOnboardingAnimation();

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Animated.View style={[styles.brand, brandStyle]}>
          <GatePassWordmark size={48} />
        </Animated.View>

        {/* Layered badge: soft halo → tinted ring → elevated core */}
        <Animated.View
          style={[styles.hero, heroStyle]}
          accessibilityElementsHidden
        >
          <Animated.View style={[styles.ripple, rippleStyle]} />
          <View style={styles.halo}>
            <View style={styles.ring}>
              <View style={styles.core}>
                <Icon
                  name="shield"
                  size={56}
                  color={COLORS.primary}
                  strokeWidth={1.8}
                />
              </View>
            </View>
          </View>
          <View style={styles.verifiedChip}>
            <View style={styles.verifiedDot}>
              <Icon
                name="check"
                size={12}
                color={COLORS.white}
                strokeWidth={3}
              />
            </View>
            <Text style={styles.verifiedText}>Verified access</Text>
          </View>
        </Animated.View>
      </View>

      <View style={styles.bottom}>
        <Animated.View style={[styles.copy, copyStyle]}>
          <Text style={styles.eyebrow}>WELCOME TO GATEPASS</Text>
          <Text style={styles.title}>Your worksite access, made simple.</Text>
          <Text style={styles.description}>
            Sign in with your work email to view your pass, record site visits,
            and receive important safety alerts.
          </Text>
        </Animated.View>

        <Animated.View style={[styles.cta, ctaStyle]}>
          <AppButton
            label="Continue with email"
            onPress={onContinue}
            variant="primary"
            style={styles.continueButton}
          />
          <View style={styles.footer}>
            <Icon name="shield" size={14} color={COLORS.textMuted} />
            <Text style={styles.footerText}>
              Secure access for your worksite
            </Text>
          </View>
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'flex-start',
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.xxxl,
    backgroundColor: COLORS.background,
  },
  header: {
    alignItems: 'center',
    gap: SPACING.xxl,
  },
  brand: {
    alignItems: 'center',
  },
  hero: {
    alignSelf: 'center',
    alignItems: 'center',
  },
  ripple: {
    position: 'absolute',
    top: 0,
    width: HALO_SIZE,
    height: HALO_SIZE,
    borderRadius: HALO_SIZE / 2,
    borderWidth: 1.5,
    borderColor: COLORS.primaryBorder,
  },
  halo: {
    width: HALO_SIZE,
    height: HALO_SIZE,
    borderRadius: HALO_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primaryLight,
  },
  ring: {
    width: RING_SIZE,
    height: RING_SIZE,
    borderRadius: RING_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  core: {
    width: CORE_SIZE,
    height: CORE_SIZE,
    borderRadius: CORE_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...CARD_SHADOW,
  },
  verifiedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginTop: -SPACING.lg,
    paddingVertical: SPACING.sm - 2,
    paddingLeft: SPACING.sm - 2,
    paddingRight: SPACING.md,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...CARD_SHADOW,
  },
  verifiedDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.success,
  },
  verifiedText: {
    ...TYPOGRAPHY.label,
    color: COLORS.textPrimary,
  },
  bottom: {
    marginTop: SPACING.xxxl,
    gap: SPACING.xxl,
  },
  cta: {
    width: '100%',
    gap: SPACING.md,
  },
  continueButton: {
    width: '100%',
    borderRadius: RADIUS.lg,
    ...CARD_SHADOW,
  },
  copy: {
    width: '100%',
    gap: SPACING.sm,
    alignItems: 'center',
  },
  eyebrow: {
    ...TYPOGRAPHY.overline,
    color: COLORS.primary,
    letterSpacing: 1.6,
  },
  title: {
    ...TYPOGRAPHY.display,
    width: '100%',
    maxWidth: 350,
    letterSpacing: -0.7,
    textAlign: 'center',
  },
  description: {
    ...TYPOGRAPHY.body,
    width: '100%',
    maxWidth: 340,
    lineHeight: 21,
    textAlign: 'center',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs + 2,
  },
  footerText: {
    ...TYPOGRAPHY.caption,
  },
});
