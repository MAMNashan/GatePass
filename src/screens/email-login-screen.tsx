import React, { useState } from 'react';
import {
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
import { AppTextInput } from '../components/app-text-input';
import { BottomSheet } from '../components/bottom-sheet';
import { ErrorSheet } from '../components/error-sheet';
import { GatePassWordmark } from '../components/gate-pass-logo';
import { Icon } from '../components/icon';
import {
  CARD_SHADOW,
  COLORS,
  GLOW_SHADOW,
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
  const insets = useSafeAreaInsets();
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
              icon="mail"
              onPress={handleContinue}
              loading={isLoading}
              disabled={isLoading}
              variant="primary"
              size="lg"
              style={styles.submitButton}
            />
          </Animated.View>
        </View>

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
            <Icon name="chevronRight" size={15} color={COLORS.primary} />
          </Pressable>
          <View style={styles.complianceNote}>
            <Icon name="shield" size={14} color={COLORS.textMuted} />
            <Text numberOfLines={1} style={styles.note}>
              Authorized worksite access only
            </Text>
          </View>
        </Animated.View>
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
    maxWidth: 312,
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
    gap: SPACING.md,
    paddingTop: SPACING.sm,
  },
  helpLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...CARD_SHADOW,
  },
  helpLinkText: {
    ...TYPOGRAPHY.label,
    color: COLORS.primary,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.7,
    transform: [{ scale: 0.98 }],
  },
  complianceNote: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs + 2,
  },
  note: {
    ...TYPOGRAPHY.caption,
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
