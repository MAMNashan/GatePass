import React, { useState } from 'react';
import {
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { AppButton } from '../components/app-button';
import { AppTextInput } from '../components/app-text-input';
import { BottomSheet } from '../components/bottom-sheet';
import { ErrorSheet } from '../components/error-sheet';
import { GatePassWordmark } from '../components/gate-pass-logo';
import { Icon } from '../components/icon';
import {
  COLORS,
  RADIUS,
  SPACING,
  SURFACES,
  TYPOGRAPHY,
} from '../constants/theme';
import { getErrorSheetTitle, useLogin } from '../hooks/use-login';
import { useShakeAnimation } from '../hooks/use-shake-animation';
import { useStaggeredEntrance } from '../hooks/use-staggered-entrance';

interface EmailLoginScreenProps {
  initialEmail: string;
  onOtpRequested: (email: string) => void;
}

export function EmailLoginScreen({
  initialEmail,
  onOtpRequested,
}: EmailLoginScreenProps) {
  const {
    email,
    updateEmail,
    isLoading,
    error,
    requestOtp,
    isErrorSheetVisible,
    dismissErrorSheet,
  } = useLogin(initialEmail);
  const [isHelpVisible, setIsHelpVisible] = useState(false);
  const [brandStyle, introStyle, formStyle, footerStyle] =
    useStaggeredEntrance(4);
  const { shakeStyle, shake } = useShakeAnimation();
  const isValidationError = error?.code === 'validation_error';

  const handleContinue = async () => {
    if (await requestOtp()) {
      onOtpRequested(email.trim().toLowerCase());
    } else {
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
            <Text style={styles.title}>Welcome back</Text>
            <Text style={styles.description}>
              Enter your work email and we’ll send you a one-time sign-in code.
            </Text>
          </Animated.View>

          <Animated.View style={[styles.formCard, formStyle]}>
            <Animated.View style={shakeStyle}>
              <AppTextInput
                label="Work email"
                value={email}
                onChangeText={updateEmail}
                error={error?.message}
                helperText="Use your organization-issued email address."
                placeholder="you@company.com"
                keyboardType="email-address"
                textContentType="emailAddress"
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="send"
                accessibilityHint="Enter your work email to receive a one-time sign-in code."
                onSubmitEditing={handleContinue}
              />
            </Animated.View>
            <AppButton
              label="Send verification code"
              onPress={handleContinue}
              loading={isLoading}
              disabled={isLoading}
            />
          </Animated.View>

          <Animated.View style={[styles.footer, footerStyle]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Need help signing in"
              accessibilityHint="Opens sign-in and site access help."
              onPress={() => setIsHelpVisible(true)}
              hitSlop={8}
              style={({ pressed }) => [
                styles.helpLink,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.helpLinkText}>Need help signing in?</Text>
              <Icon name="chevronRight" size={16} color={COLORS.primary} />
            </Pressable>
            <View style={styles.complianceNote}>
              <Icon name="shield" size={14} color={COLORS.textMuted} />
              <Text style={styles.note}>
                By continuing, you agree to use GatePass for authorized site
                access.
              </Text>
            </View>
          </Animated.View>
        </View>
      </ScrollView>

      <ErrorSheet
        visible={isErrorSheetVisible && error !== null}
        title={error ? getErrorSheetTitle(error) : ''}
        message={
          isValidationError
            ? `${error.message} Use your full work email, for example name@company.com.`
            : error?.message ?? ''
        }
        actionLabel={isValidationError ? 'Edit email' : 'Try again'}
        onClose={dismissErrorSheet}
        testID="sign-in-error-sheet"
      />

      <BottomSheet
        visible={isHelpVisible}
        onClose={() => setIsHelpVisible(false)}
        title="Need help signing in?"
        testID="sign-in-help-sheet"
      >
        <Text style={styles.helpDescription}>
          Sign in with the work email associated with your organization. Site
          access is managed by your employer.
        </Text>
        <View style={styles.helpCallout}>
          <Icon name="info" size={20} color={COLORS.primary} />
          <Text style={styles.helpCalloutText}>
            If you’re unsure which email to use or can’t access your account,
            contact your site administrator.
          </Text>
        </View>
        <AppButton label="Got it" onPress={() => setIsHelpVisible(false)} />
      </BottomSheet>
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
    maxWidth: 320,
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
  helpLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingVertical: SPACING.xs,
  },
  helpLinkText: {
    ...TYPOGRAPHY.label,
    color: COLORS.primary,
  },
  pressed: {
    opacity: 0.6,
  },
  // Narrow so the shield icon sits beside the wrapped text, not far left.
  complianceNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs + 2,
    maxWidth: 300,
  },
  note: {
    ...TYPOGRAPHY.caption,
    flexShrink: 1,
    textAlign: 'center',
  },
  helpDescription: {
    ...TYPOGRAPHY.body,
  },
  helpCallout: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primaryLight,
  },
  helpCalloutText: {
    ...TYPOGRAPHY.body,
    flex: 1,
  },
});
