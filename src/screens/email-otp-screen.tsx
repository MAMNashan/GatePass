import React from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { AppButton } from '../components/app-button';
import { GatePassWordmark } from '../components/gate-pass-logo';
import { OtpCodeInput } from '../components/otp-code-input';
import { COLORS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { useOtpVerify, maskEmail } from '../hooks/use-otp-verify';

interface EmailOtpScreenProps {
  email: string;
  onChangeEmail: () => void;
}

export function EmailOtpScreen({ email, onChangeEmail }: EmailOtpScreenProps) {
  const {
    code,
    updateCode,
    secondsUntilResend,
    canResend,
    isResending,
    isVerifying,
    error,
    resendOtp,
    verifyCode,
  } = useOtpVerify(email);
  const minutes = Math.floor(secondsUntilResend / 60)
    .toString()
    .padStart(2, '0');
  const seconds = (secondsUntilResend % 60).toString().padStart(2, '0');

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
    >
      <GatePassWordmark size={46} />
      <Text style={styles.eyebrow}>EMAIL VERIFICATION</Text>
      <Text style={styles.title}>Check your inbox</Text>
      <Text style={styles.description}>
        Enter the 6-digit code sent to{' '}
        <Text style={styles.email}>{maskEmail(email)}</Text>
      </Text>
      <AppButton
        label="Change email"
        onPress={onChangeEmail}
        variant="ghost"
        size="sm"
        style={styles.changeEmail}
      />
      <OtpCodeInput value={code} onChange={updateCode} error={error?.message} />
      <AppButton
        label="Verify and continue"
        onPress={verifyCode}
        loading={isVerifying}
        disabled={isVerifying}
        style={styles.button}
      />
      <Text style={styles.resendLabel}>Didn’t receive a code?</Text>
      <AppButton
        label={
          canResend ? 'Resend code' : `Resend code in ${minutes}:${seconds}`
        }
        onPress={resendOtp}
        loading={isResending}
        disabled={!canResend || isResending}
        variant="ghost"
        size="md"
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    gap: SPACING.lg,
    padding: SPACING.xl,
    backgroundColor: COLORS.background,
  },
  eyebrow: {
    ...TYPOGRAPHY.overline,
    color: COLORS.primary,
    marginTop: SPACING.xl,
  },
  title: {
    ...TYPOGRAPHY.display,
  },
  description: {
    ...TYPOGRAPHY.body,
  },
  email: {
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  changeEmail: {
    alignSelf: 'flex-start',
  },
  button: {
    marginTop: SPACING.sm,
  },
  resendLabel: {
    ...TYPOGRAPHY.caption,
    textAlign: 'center',
  },
});
