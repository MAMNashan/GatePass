import React from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { AppButton } from '../components/app-button';
import { AppTextInput } from '../components/app-text-input';
import { GatePassWordmark } from '../components/gate-pass-logo';
import { COLORS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { useLogin } from '../hooks/use-login';

interface EmailLoginScreenProps {
  initialEmail: string;
  onOtpRequested: (email: string) => void;
}

export function EmailLoginScreen({
  initialEmail,
  onOtpRequested,
}: EmailLoginScreenProps) {
  const { email, updateEmail, isLoading, error, requestOtp } =
    useLogin(initialEmail);

  const handleContinue = async () => {
    if (await requestOtp()) {
      onOtpRequested(email.trim().toLowerCase());
    }
  };

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
    >
      <GatePassWordmark size={46} />
      <Text style={styles.eyebrow}>EMAIL SIGN IN</Text>
      <Text style={styles.title}>Welcome back</Text>
      <Text style={styles.description}>
        Enter your work email. We’ll send you a one-time sign-in code.
      </Text>
      <AppTextInput
        label="Work email"
        value={email}
        onChangeText={updateEmail}
        error={error?.message}
        placeholder="you@company.com"
        keyboardType="email-address"
        textContentType="emailAddress"
        autoComplete="email"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="send"
        onSubmitEditing={handleContinue}
      />
      <AppButton
        label="Send verification code"
        onPress={handleContinue}
        loading={isLoading}
        disabled={isLoading}
        style={styles.button}
      />
      <Text style={styles.note}>
        By continuing, you agree to use GatePass for authorized site access.
      </Text>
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
    marginBottom: SPACING.md,
  },
  button: {
    marginTop: SPACING.sm,
  },
  note: {
    ...TYPOGRAPHY.caption,
    textAlign: 'center',
    marginTop: SPACING.sm,
  },
});
