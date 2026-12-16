import { useCallback, useState } from 'react';
import { mapApiError, AppApiError } from '../api/api-error';
import { requestOtp as requestEmailOtp } from '../api/services/auth-service';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;

function createValidationError(): AppApiError {
  return {
    code: 'validation_error',
    message: 'Enter a valid email address.',
    status: 400,
    isRetryable: false,
  };
}

export function useLogin(initialEmail = '') {
  const [email, setEmail] = useState(initialEmail);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<AppApiError | null>(null);

  const updateEmail = useCallback((value: string) => {
    setEmail(value);
    setError(null);
  }, []);

  const requestOtp = useCallback(async (): Promise<boolean> => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(normalizedEmail)) {
      setError(createValidationError());
      return false;
    }

    setIsLoading(true);
    setError(null);
    try {
      await requestEmailOtp({ email: normalizedEmail });
      setEmail(normalizedEmail);
      return true;
    } catch (requestError) {
      setError(mapApiError(requestError));
      return false;
    } finally {
      setIsLoading(false);
    }
  }, [email]);

  return {
    email,
    updateEmail,
    isLoading,
    error,
    requestOtp,
  };
}
