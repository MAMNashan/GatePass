import React from 'react';
import {
  ActivityIndicator,
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { AppButton } from '../components/app-button';
import { ErrorSheet } from '../components/error-sheet';
import { GatePassWordmark } from '../components/gate-pass-logo';
import { Icon } from '../components/icon';
import { OtpCodeInput } from '../components/otp-code-input';
import {
  COLORS,
  RADIUS,
  SPACING,
  SURFACES,
  TYPOGRAPHY,
} from '../constants/theme';
import {
  getOtpErrorSheetTitle,
  maskEmail,
  useOtpVerify,
} from '../hooks/use-otp-verify';
import { useShakeAnimation } from '../hooks/use-shake-animation';
import { useStaggeredEntrance } from '../hooks/use-staggered-entrance';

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
    isErrorSheetVisible,
    dismissErrorSheet,
  } = useOtpVerify(email);
  const [brandStyle, introStyle, formStyle, footerStyle] =
    useStaggeredEntrance(4);
  const { shakeStyle, shake } = useShakeAnimation();
  const minutes = Math.floor(secondsUntilResend / 60)
    .toString()
    .padStart(2, '0');
  const seconds = (secondsUntilResend % 60).toString().padStart(2, '0');
  const isCodeError =
    error?.code === 'invalid_otp' || error?.code === 'incomplete_otp';

  const handleVerify = async () => {
    if (!(await verifyCode())) {
      shake();
    }
  };

  return (
    <>
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
      >
        <Animated.View style={[styles.brand, brandStyle]}>
          <GatePassWordmark size={68} layout="stacked" />
          <Text style={styles.tagline}>Smart site access</Text>
        </Animated.View>

        <View style={styles.main}>
          <Animated.View style={[styles.intro, introStyle]}>
            <Text style={styles.title}>Check your inbox</Text>
            <Text style={styles.description}>
              Enter the 6-digit code we sent to
            </Text>
            <View style={styles.emailRow}>
              <View style={styles.emailChip}>
                <Icon name="checkIn" size={14} color={COLORS.primary} />
                <Text style={styles.emailText} numberOfLines={1}>
                  {maskEmail(email)}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Change email"
                onPress={onChangeEmail}
                hitSlop={8}
                style={({ pressed }) => pressed && styles.pressed}
              >
                <Text style={styles.linkText}>Change</Text>
              </Pressable>
            </View>
          </Animated.View>

          <Animated.View style={[styles.formCard, formStyle]}>
            <Animated.View style={shakeStyle}>
              <OtpCodeInput
                value={code}
                onChange={updateCode}
                error={error?.message}
              />
            </Animated.View>
            <AppButton
              label="Verify and continue"
              onPress={handleVerify}
              loading={isVerifying}
              disabled={isVerifying}
            />
          </Animated.View>

          <Animated.View style={[styles.footer, footerStyle]}>
            <Text style={styles.resendLabel}>Didn’t receive a code?</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                isResending
                  ? 'Sending verification code'
                  : canResend
                  ? 'Resend code'
                  : `Resend code in ${minutes}:${seconds}`
              }
              accessibilityHint={
                canResend
                  ? 'Requests a new verification code.'
                  : 'Available when the countdown finishes.'
              }
              accessibilityState={{
                disabled: !canResend || isResending,
                busy: isResending,
              }}
              disabled={!canResend || isResending}
              onPress={resendOtp}
              hitSlop={8}
              style={({ pressed }) => [
                styles.resendButton,
                !canResend && styles.resendButtonDisabled,
                pressed && !isResending && styles.pressed,
              ]}
            >
              {isResending ? (
                <ActivityIndicator size="small" color={COLORS.primary} />
              ) : (
                <Icon
                  name="refresh"
                  size={15}
                  color={canResend ? COLORS.primary : COLORS.textMuted}
                />
              )}
              <Text
                style={[styles.resendText, !canResend && styles.resendDisabled]}
              >
                {isResending
                  ? 'Sending code…'
                  : canResend
                  ? 'Resend code'
                  : `Resend in ${minutes}:${seconds}`}
              </Text>
            </Pressable>
            <Text style={styles.note}>
              Check your spam folder if the email doesn’t arrive.
            </Text>
          </Animated.View>
        </View>
      </ScrollView>

      <ErrorSheet
        visible={isErrorSheetVisible && error !== null}
        title={error ? getOtpErrorSheetTitle(error) : ''}
        message={
          isCodeError
            ? `${error.message} Check the latest email from GatePass and try again.`
            : error?.message ?? ''
        }
        actionLabel={isCodeError ? 'Re-enter code' : 'Try again'}
        onClose={dismissErrorSheet}
        testID="otp-error-sheet"
      />
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.xxl,
    paddingBottom: SPACING.xl,
    backgroundColor: COLORS.background,
  },
  brand: {
    alignItems: 'center',
    gap: SPACING.xs,
  },
  tagline: {
    ...TYPOGRAPHY.overline,
    letterSpacing: 2,
  },
  // Centres the form block (intro, card, footer) under the brand.
  main: {
    flex: 1,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    justifyContent: 'center',
    gap: SPACING.xl,
    paddingTop: SPACING.xl,
  },
  intro: {
    alignItems: 'center',
    gap: SPACING.sm,
  },
  title: {
    ...TYPOGRAPHY.display,
    textAlign: 'center',
  },
  description: {
    ...TYPOGRAPHY.body,
    textAlign: 'center',
  },
  emailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    maxWidth: '100%',
  },
  emailChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs + 2,
    flexShrink: 1,
    paddingVertical: SPACING.xs + 2,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  emailText: {
    ...TYPOGRAPHY.label,
    color: COLORS.textPrimary,
    flexShrink: 1,
  },
  linkText: {
    ...TYPOGRAPHY.label,
    color: COLORS.primary,
  },
  pressed: {
    opacity: 0.6,
  },
  formCard: {
    ...SURFACES.card,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    gap: SPACING.lg,
  },
  footer: {
    alignItems: 'center',
    gap: SPACING.md,
  },
  resendLabel: {
    ...TYPOGRAPHY.label,
    color: COLORS.textSecondary,
  },
  resendButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    minHeight: 40,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    backgroundColor: COLORS.primaryLight,
  },
  resendButtonDisabled: {
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceAlt,
  },
  resendText: {
    ...TYPOGRAPHY.label,
    color: COLORS.primary,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  resendDisabled: {
    color: COLORS.textMuted,
  },
  note: {
    ...TYPOGRAPHY.caption,
    textAlign: 'center',
  },
});
