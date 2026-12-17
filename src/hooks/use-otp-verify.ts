import { useCallback, useEffect, useState } from 'react';
import { mapApiError, AppApiError } from '../api/api-error';
import {
  requestOtp as requestEmailOtp,
  verifyOtp as verifyEmailOtp,
} from '../api/services/auth-service';
import { useErrorSheet } from './use-error-sheet';

export const OTP_RESEND_INTERVAL_SECONDS = 60;

export function maskEmail(email: string): string {
  const [localPart = '', domain = ''] = email.split('@');
  if (!localPart || !domain) {
    return email;
  }
  const visible = localPart.length > 2 ? localPart.slice(0, 2) : localPart[0];
  return `${visible}${'•'.repeat(
    Math.max(3, localPart.length - visible.length),
  )}@${domain}`;
}

const ERROR_SHEET_TITLES: Record<string, string> = {
  incomplete_otp: 'Code incomplete',
  invalid_otp: 'Incorrect code',
  rate_limit_exceeded: 'Too many attempts',
  network_error: 'No connection',
};

/** Title for the OTP error bottom sheet, based on the error code. */
export function getOtpErrorSheetTitle(error: AppApiError): string {
  return ERROR_SHEET_TITLES[error.code] ?? 'Couldn’t verify your code';
}

export function useOtpVerify(email: string) {
  const [code, setCode] = useState('');
  const [secondsUntilResend, setSecondsUntilResend] = useState(
    OTP_RESEND_INTERVAL_SECONDS,
  );
  const [isResending, setIsResending] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const {
    error,
    isErrorSheetVisible,
    showError,
    clearError,
    dismissErrorSheet,
  } = useErrorSheet();

  useEffect(() => {
    if (secondsUntilResend <= 0) {
      return;
    }
    const timer = setInterval(() => {
      setSecondsUntilResend(seconds => Math.max(0, seconds - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [secondsUntilResend]);

  const updateCode = useCallback(
    (value: string) => {
      setCode(value.replace(/\D/gu, '').slice(0, 6));
      clearError();
    },
    [clearError],
  );

  const resendOtp = useCallback(async (): Promise<boolean> => {
    if (secondsUntilResend > 0 || isResending) {
      return false;
    }
    setIsResending(true);
    clearError();
    try {
      await requestEmailOtp({ email });
      setCode('');
      setSecondsUntilResend(OTP_RESEND_INTERVAL_SECONDS);
      return true;
    } catch (requestError) {
      showError(mapApiError(requestError));
      return false;
    } finally {
      setIsResending(false);
    }
  }, [clearError, email, isResending, secondsUntilResend, showError]);

  const verifyCode = useCallback(async (): Promise<boolean> => {
    if (code.length !== 6) {
      showError({
        code: 'incomplete_otp',
        message: 'Enter the complete 6-digit code.',
        status: 400,
        isRetryable: false,
      });
      return false;
    }
    setIsVerifying(true);
    clearError();
    try {
      await verifyEmailOtp({ email, otp: code });
      return true;
    } catch (verifyError) {
      showError(mapApiError(verifyError));
      return false;
    } finally {
      setIsVerifying(false);
    }
  }, [clearError, code, email, showError]);

  return {
    code,
    updateCode,
    secondsUntilResend,
    canResend: secondsUntilResend === 0,
    isResending,
    isVerifying,
    error,
    resendOtp,
    verifyCode,
    isErrorSheetVisible,
    dismissErrorSheet,
  };
}
