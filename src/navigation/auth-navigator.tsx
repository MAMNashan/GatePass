import React, { useCallback, useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet } from 'react-native';
import { useHardwareBack } from '../hooks/use-hardware-back';
import { EmailLoginScreen } from '../screens/email-login-screen';
import { EmailOtpScreen } from '../screens/email-otp-screen';
import { OnboardingScreen } from '../screens/onboarding-screen';
import { VisitorKioskScreen } from '../screens/visitor-kiosk-screen';

export type AuthRoute =
  | 'onboarding'
  | 'email-login'
  | 'email-otp'
  | 'visitor-kiosk';

export interface AuthNavigatorProps {
  /** Initial route inside the Auth stack (defaults to `onboarding`). */
  initialRoute?: AuthRoute;
  /** Called whenever the visitor kiosk dark chrome becomes active or inactive. */
  onVisitorKioskChange?: (isVisitorKiosk: boolean) => void;
}

/**
 * Unauthenticated navigation flow (Onboarding -> Email Login -> Email OTP,
 * plus Visitor Kiosk). Mounted exclusively when signed out so protected Main
 * screens cannot be navigated back to.
 */
export function AuthNavigator({
  initialRoute = 'onboarding',
  onVisitorKioskChange,
}: AuthNavigatorProps) {
  const [route, setRoute] = useState<AuthRoute>(initialRoute);
  const [pendingEmail, setPendingEmail] = useState('');

  useEffect(() => {
    onVisitorKioskChange?.(route === 'visitor-kiosk');
  }, [onVisitorKioskChange, route]);

  useEffect(() => {
    return () => {
      onVisitorKioskChange?.(false);
    };
  }, [onVisitorKioskChange]);

  const handleBack = useCallback((): boolean => {
    if (route === 'email-otp') {
      setRoute('email-login');
      return true;
    }
    if (route === 'email-login') {
      setRoute('onboarding');
      return true;
    }
    // VisitorKioskScreen manages its own internal sub-step back handling.
    if (route === 'visitor-kiosk') {
      return false;
    }
    return false;
  }, [route]);

  useHardwareBack(handleBack);

  return (
    <KeyboardAvoidingView
      testID="auth-navigator"
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {route === 'onboarding' ? (
        <OnboardingScreen
          onContinue={() => setRoute('email-login')}
          onVisitorMode={() => setRoute('visitor-kiosk')}
        />
      ) : null}
      {route === 'visitor-kiosk' ? (
        <VisitorKioskScreen onExit={() => setRoute('onboarding')} />
      ) : null}
      {route === 'email-login' ? (
        <EmailLoginScreen
          initialEmail={pendingEmail}
          onOtpRequested={email => {
            setPendingEmail(email);
            setRoute('email-otp');
          }}
        />
      ) : null}
      {route === 'email-otp' ? (
        <EmailOtpScreen
          email={pendingEmail}
          onChangeEmail={() => setRoute('email-login')}
        />
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
