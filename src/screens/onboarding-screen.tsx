import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AppButton } from '../components/app-button';
import { GatePassWordmark } from '../components/gate-pass-logo';
import { Icon } from '../components/icon';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';

interface OnboardingScreenProps {
  onContinue: () => void;
}

export function OnboardingScreen({ onContinue }: OnboardingScreenProps) {
  return (
    <View style={styles.container}>
      <View style={styles.brand}>
        <GatePassWordmark size={54} />
      </View>
      <View style={styles.illustration}>
        <View style={styles.iconCircle}>
          <Icon name="shield" size={76} color={COLORS.primary} />
        </View>
        <View style={styles.checkCircle}>
          <Icon name="check" size={24} color={COLORS.white} strokeWidth={3} />
        </View>
      </View>
      <View style={styles.copy}>
        <Text style={styles.eyebrow}>WELCOME TO GATEPASS</Text>
        <Text style={styles.title}>Your worksite access, made simple.</Text>
        <Text style={styles.description}>
          Sign in with your work email to view your pass, record site visits,
          and receive important safety alerts.
        </Text>
      </View>
      <AppButton label="Continue with email" onPress={onContinue} />
      <Text style={styles.footer}>Secure access for your worksite</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'space-between',
    padding: SPACING.xl,
    paddingBottom: SPACING.xxl,
    backgroundColor: COLORS.background,
  },
  brand: {
    alignItems: 'center',
    paddingTop: SPACING.lg,
  },
  illustration: {
    alignSelf: 'center',
    width: 220,
    height: 220,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADIUS.xl * 2,
    backgroundColor: COLORS.primaryLight,
  },
  iconCircle: {
    width: 144,
    height: 144,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 72,
    backgroundColor: COLORS.surface,
  },
  checkCircle: {
    position: 'absolute',
    right: 24,
    bottom: 24,
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
    backgroundColor: COLORS.success,
  },
  copy: {
    gap: SPACING.md,
  },
  eyebrow: {
    ...TYPOGRAPHY.overline,
    color: COLORS.primary,
    textAlign: 'center',
  },
  title: {
    ...TYPOGRAPHY.display,
    textAlign: 'center',
  },
  description: {
    ...TYPOGRAPHY.body,
    textAlign: 'center',
    lineHeight: 23,
  },
  footer: {
    ...TYPOGRAPHY.caption,
    textAlign: 'center',
  },
});
