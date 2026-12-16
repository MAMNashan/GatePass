import { useCallback, useEffect, useState } from 'react';
import { mapApiError, AppApiError } from '../api/api-error';
import {
  requestOtp as requestEmailOtp,
  verifyOtp as verifyEmailOtp,
} from '../api/services/auth-service';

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

export function useOtpVerify(email: string) {
  const [code, setCode] = useState('');
  const [secondsUntilResend, setSecondsUntilResend] = useState(
    OTP_RESEND_INTERVAL_SECONDS,
  );
  const [isResending, setIsResending] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [error, setError] = useState<AppApiError | null>(null);

  useEffect(() => {
    if (secondsUntilResend <= 0) {
      return;
    }
    const timer = setInterval(() => {
      setSecondsUntilResend(seconds => Math.max(0, seconds - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [secondsUntilResend]);

  const updateCode = useCallback((value: string) => {
    setCode(value.replace(/\D/gu, '').slice(0, 6));
    setError(null);
  }, []);

  const resendOtp = useCallback(async (): Promise<boolean> => {
    if (secondsUntilResend > 0 || isResending) {
      return false;
    }
    setIsResending(true);
    setError(null);
    try {
      await requestEmailOtp({ email });
      setCode('');
      setSecondsUntilResend(OTP_RESEND_INTERVAL_SECONDS);
      return true;
    } catch (requestError) {
      setError(mapApiError(requestError));
      return false;
    } finally {
      setIsResending(false);
    }
  }, [email, isResending, secondsUntilResend]);

  const verifyCode = useCallback(async (): Promise<boolean> => {
    if (code.length !== 6) {
      setError({
        code: 'invalid_otp',
        message: 'Enter the complete 6-digit code.',
        status: 400,
        isRetryable: false,
      });
      return false;
    }
    setIsVerifying(true);
    setError(null);
    try {
      await verifyEmailOtp({ email, otp: code });
      return true;
    } catch (verifyError) {
      setError(mapApiError(verifyError));
      return false;
    } finally {
      setIsVerifying(false);
    }
  }, [code, email]);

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
  };
}
