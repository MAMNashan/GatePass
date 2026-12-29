import React from 'react';
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppButton } from '../components/app-button';
import { GatePassLogo, GatePassWordmark } from '../components/gate-pass-logo';
import { Icon } from '../components/icon';
import {
  CARD_SHADOW,
  COLORS,
  GLOW_SHADOW,
  RADIUS,
  SPACING,
  TYPOGRAPHY,
} from '../constants/theme';
import { useOnboardingAnimation } from '../hooks/use-onboarding-animation';

const HALO_SIZE = 240;
const RING_SIZE = 180;
const CORE_SIZE = 122;
/** Below this window height the badge shrinks so both buttons fit. */
const COMPACT_HEIGHT = 760;

interface OnboardingScreenProps {
  onContinue: () => void;
  onVisitorMode: () => void;
}

export function OnboardingScreen({
  onContinue,
  onVisitorMode,
}: OnboardingScreenProps) {
  const insets = useSafeAreaInsets();
  const isCompact = useWindowDimensions().height < COMPACT_HEIGHT;
  const {
    brandStyle,
    heroStyle,
    chipStyle,
    welcomeStyle,
    copyStyle,
    ctaStyle,
    primaryRippleStyle,
    secondaryRippleStyle,
    tapRippleStyle,
    coreFloatStyle,
    heroPressStyle,
    chipBounceStyle,
    triggerHeroPulse,
  } = useOnboardingAnimation();

  const bottomPadding = Math.max(insets.bottom, SPACING.md) + SPACING.sm;

  return (
    <View style={[styles.container, { paddingBottom: bottomPadding }]}>
      {/* Subtle ambient glow behind the center shield */}
      <View pointerEvents="none" style={styles.ambientOrb} />

      {/* Top brand wordmark */}
      <Animated.View style={[styles.brand, brandStyle]}>
        <GatePassWordmark size={48} />
      </Animated.View>

      {/* Balanced center showcase + refined typography */}
      <View style={styles.centerContent}>
        <View style={isCompact && styles.heroCompact}>
          <Animated.View style={[styles.hero, heroStyle]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Verified access badge"
              accessibilityHint="Tap to pulse the GatePass verification shield"
              onPress={triggerHeroPulse}
              style={styles.heroInteractive}
            >
              <Animated.View
                pointerEvents="none"
                style={[styles.ripple, primaryRippleStyle]}
              />
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.ripple,
                  styles.rippleSecondary,
                  secondaryRippleStyle,
                ]}
              />
              <Animated.View
                pointerEvents="none"
                style={[styles.ripple, styles.rippleTap, tapRippleStyle]}
              />

              <View style={styles.halo}>
                <View style={styles.ring}>
                  <Animated.View
                    style={[styles.core, coreFloatStyle, heroPressStyle]}
                  >
                    <GatePassLogo size={58} />
                  </Animated.View>
                </View>
              </View>

              <Animated.View
                style={[styles.verifiedChip, chipStyle, chipBounceStyle]}
              >
                <View style={styles.verifiedDot}>
                  <Icon
                    name="check"
                    size={12}
                    color={COLORS.white}
                    strokeWidth={3}
                  />
                </View>
                <Text style={styles.verifiedText}>Verified access</Text>
              </Animated.View>
            </Pressable>
          </Animated.View>
        </View>

        <View style={styles.copySection}>
          <Animated.View style={welcomeStyle}>
            <Text style={styles.welcomeText}>
              Welcome to <Text style={styles.welcomeBrand}>GatePass</Text>
            </Text>
          </Animated.View>

          <Animated.View style={[styles.copy, copyStyle]}>
            <Text style={styles.title}>Your worksite access, made simple.</Text>
            <Text style={styles.description}>
              Sign in with your work email to view your pass, record site
              visits, and receive important safety alerts.
            </Text>
          </Animated.View>
        </View>
      </View>

      {/* Bottom CTA dock anchored close to the safe area */}
      <Animated.View style={[styles.ctaDock, ctaStyle]}>
        <AppButton
          label="Continue with email"
          icon="mail"
          onPress={onContinue}
          variant="primary"
          size="lg"
          style={styles.continueButton}
        />
        <AppButton
          label="Visitor check-in"
          icon="idCard"
          onPress={onVisitorMode}
          variant="outline"
          style={styles.visitorButton}
        />
        <View style={styles.footer}>
          <Icon name="shield" size={14} color={COLORS.textMuted} />
          <Text style={styles.footerText}>Secure access for your worksite</Text>
        </View>
      </Animated.View>
    </View>
  );
}

const CORE_SHADOW = Platform.select({
  ios: {
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.14,
    shadowRadius: 20,
  },
  android: {
    elevation: 6,
  },
  default: {},
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.sm,
    backgroundColor: COLORS.background,
    overflow: 'hidden',
  },
  ambientOrb: {
    position: 'absolute',
    top: 84,
    alignSelf: 'center',
    width: 340,
    height: 340,
    borderRadius: 170,
    backgroundColor: COLORS.primaryLight,
    opacity: 0.72,
  },
  brand: {
    alignItems: 'center',
    paddingTop: SPACING.xs,
  },
  centerContent: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: SPACING.xxl + 4,
    paddingVertical: SPACING.md,
  },
  hero: {
    alignSelf: 'center',
    alignItems: 'center',
  },
  heroCompact: {
    transform: [{ scale: 0.72 }],
    marginVertical: -SPACING.xxxl,
  },
  heroInteractive: {
    alignItems: 'center',
    justifyContent: 'center',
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
  rippleSecondary: {
    borderWidth: 1,
    borderColor: COLORS.brandAccent,
  },
  rippleTap: {
    borderWidth: 2,
    borderColor: COLORS.primary,
  },
  halo: {
    width: HALO_SIZE,
    height: HALO_SIZE,
    borderRadius: HALO_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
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
    borderColor: COLORS.primaryBorder,
    ...CORE_SHADOW,
  },
  verifiedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginTop: -SPACING.lg,
    paddingVertical: SPACING.xs + 3,
    paddingLeft: SPACING.xs + 3,
    paddingRight: SPACING.md + 2,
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
    letterSpacing: -0.1,
  },
  copySection: {
    width: '100%',
    alignItems: 'center',
    gap: SPACING.sm + 2,
  },
  welcomeText: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    color: COLORS.textSecondary,
    letterSpacing: 0.4,
    textAlign: 'center',
  },
  welcomeBrand: {
    fontWeight: '800',
    color: COLORS.primary,
    letterSpacing: 0.2,
  },
  copy: {
    width: '100%',
    gap: SPACING.md,
    alignItems: 'center',
  },
  title: {
    ...TYPOGRAPHY.display,
    fontSize: 31,
    lineHeight: 37,
    width: '100%',
    maxWidth: 340,
    letterSpacing: -0.8,
    textAlign: 'center',
    color: COLORS.brandNavy,
  },
  description: {
    ...TYPOGRAPHY.body,
    fontSize: 15.5,
    lineHeight: 23,
    width: '100%',
    maxWidth: 320,
    textAlign: 'center',
    color: COLORS.textSecondary,
  },
  ctaDock: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    gap: SPACING.md,
    paddingTop: SPACING.sm,
  },
  continueButton: {
    width: '100%',
    borderRadius: RADIUS.lg,
    ...GLOW_SHADOW,
  },
  visitorButton: {
    width: '100%',
    borderRadius: RADIUS.lg,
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
