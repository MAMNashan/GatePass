import { useCallback, useState } from 'react';
import { mapApiError, AppApiError } from '../api/api-error';
import { requestOtp as requestEmailOtp } from '../api/services/auth-service';
import { useErrorSheet } from './use-error-sheet';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;

function createValidationError(): AppApiError {
  return {
    code: 'validation_error',
    message: 'Enter a valid email address.',
    status: 400,
    isRetryable: false,
  };
}

const ERROR_SHEET_TITLES: Record<string, string> = {
  validation_error: 'Check your email address',
  rate_limit_exceeded: 'Too many attempts',
  network_error: 'No connection',
};

/** Title for the error bottom sheet, based on the error code. */
export function getErrorSheetTitle(error: AppApiError): string {
  return ERROR_SHEET_TITLES[error.code] ?? 'Couldn’t send your code';
}

export function useLogin(initialEmail = '') {
  const [email, setEmail] = useState(initialEmail);
  const [isLoading, setIsLoading] = useState(false);
  const {
    error,
    isErrorSheetVisible,
    showError,
    clearError,
    dismissErrorSheet,
  } = useErrorSheet();

  // Editing the email clears the inline error and red button state.
  const updateEmail = useCallback(
    (value: string) => {
      setEmail(value);
      clearError();
    },
    [clearError],
  );

  const requestOtp = useCallback(async (): Promise<boolean> => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(normalizedEmail)) {
      showError(createValidationError());
      return false;
    }

    setIsLoading(true);
    clearError();
    try {
      await requestEmailOtp({ email: normalizedEmail });
      setEmail(normalizedEmail);
      return true;
    } catch (requestError) {
      showError(mapApiError(requestError));
      return false;
    } finally {
      setIsLoading(false);
    }
  }, [clearError, email, showError]);

  return {
    email,
    updateEmail,
    isLoading,
    error,
    requestOtp,
    isErrorSheetVisible,
    dismissErrorSheet,
  };
}
