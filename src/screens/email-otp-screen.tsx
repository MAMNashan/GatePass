import React from 'react';
import {
  ActivityIndicator,
  Animated,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppButton } from '../components/app-button';
import { ErrorSheet } from '../components/error-sheet';
import { GatePassWordmark } from '../components/gate-pass-logo';
import { Icon } from '../components/icon';
import { OtpCodeInput } from '../components/otp-code-input';
import {
  CARD_SHADOW,
  COLORS,
  GLOW_SHADOW,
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
  const insets = useSafeAreaInsets();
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

  const bottomPadding = Math.max(insets.bottom, SPACING.md) + SPACING.sm;

  return (
    <>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.container,
          { paddingBottom: bottomPadding },
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
      >
        <View pointerEvents="none" style={styles.ambientOrb} />

        <Animated.View style={[styles.brand, brandStyle]}>
          <GatePassWordmark size={58} layout="stacked" />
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
                <Icon name="mail" size={14} color={COLORS.primary} />
                <Text style={styles.emailText} numberOfLines={1}>
                  {maskEmail(email)}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Change email"
                onPress={onChangeEmail}
                hitSlop={8}
                style={({ pressed }) => [
                  styles.changeButton,
                  pressed && styles.pressed,
                ]}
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
              icon="shield"
              onPress={handleVerify}
              loading={isVerifying}
              disabled={isVerifying}
              variant="primary"
              size="lg"
              style={styles.submitButton}
            />
          </Animated.View>
        </View>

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

const ELEVATED_CARD_SHADOW = Platform.select({
  ios: {
    shadowColor: COLORS.navy,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.06,
    shadowRadius: 18,
  },
  android: {
    elevation: 4,
  },
  default: {},
});

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  container: {
    flexGrow: 1,
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.lg,
    backgroundColor: COLORS.background,
    overflow: 'hidden',
  },
  ambientOrb: {
    position: 'absolute',
    top: -40,
    alignSelf: 'center',
    width: 320,
    height: 320,
    borderRadius: 160,
    backgroundColor: COLORS.primaryLight,
    opacity: 0.72,
  },
  brand: {
    alignItems: 'center',
    gap: SPACING.xs + 2,
    paddingTop: SPACING.sm,
  },
  tagline: {
    ...TYPOGRAPHY.overline,
    letterSpacing: 2.2,
  },
  main: {
    flex: 1,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    justifyContent: 'center',
    gap: SPACING.xl,
    paddingVertical: SPACING.xl,
  },
  intro: {
    alignItems: 'center',
    gap: SPACING.sm + 2,
  },
  title: {
    ...TYPOGRAPHY.display,
    fontSize: 30,
    lineHeight: 36,
    letterSpacing: -0.8,
    color: COLORS.brandNavy,
    textAlign: 'center',
  },
  description: {
    ...TYPOGRAPHY.body,
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
  },
  emailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm + 2,
    maxWidth: '100%',
    marginTop: SPACING.xs,
  },
  emailChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs + 2,
    flexShrink: 1,
    paddingVertical: SPACING.xs + 3,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...CARD_SHADOW,
  },
  emailText: {
    ...TYPOGRAPHY.label,
    color: COLORS.textPrimary,
    flexShrink: 1,
  },
  changeButton: {
    paddingVertical: SPACING.xs,
    paddingHorizontal: SPACING.xs,
  },
  linkText: {
    ...TYPOGRAPHY.label,
    color: COLORS.primary,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.7,
    transform: [{ scale: 0.98 }],
  },
  formCard: {
    ...SURFACES.card,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg + 4,
    gap: SPACING.lg,
    ...ELEVATED_CARD_SHADOW,
  },
  submitButton: {
    width: '100%',
    borderRadius: RADIUS.lg,
    ...GLOW_SHADOW,
  },
  footer: {
    width: '100%',
    alignItems: 'center',
    gap: SPACING.sm + 2,
    paddingTop: SPACING.sm,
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
    ...CARD_SHADOW,
  },
  resendButtonDisabled: {
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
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
    marginTop: SPACING.xs,
  },
});
