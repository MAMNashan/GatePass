import { useCallback, useEffect, useState } from 'react';
import { APP_CONFIG } from '../constants/config';

export const EVACUATION_PASSCODE_LENGTH = 4;

export type PasscodeValidationResult =
  | { valid: true }
  | { valid: false; message: string };

export function sanitizePasscodeInput(raw: string): string {
  return raw.replace(/\D/gu, '').slice(0, EVACUATION_PASSCODE_LENGTH);
}

export function validateEvacuationPasscode(
  passcode: string,
  expectedPasscode: string = APP_CONFIG.EVACUATION_CONFIRM_PASSCODE,
): PasscodeValidationResult {
  if (passcode.length < EVACUATION_PASSCODE_LENGTH) {
    return {
      valid: false,
      message: `Enter all ${EVACUATION_PASSCODE_LENGTH} digits to confirm evacuation.`,
    };
  }

  if (passcode !== expectedPasscode) {
    return {
      valid: false,
      message: 'Incorrect passcode. Please try again.',
    };
  }

  return { valid: true };
}

interface UseEvacuationConfirmOptions {
  visible: boolean;
  onConfirm: () => Promise<void> | void;
  onCancel: () => void;
  expectedPasscode?: string;
}

export function useEvacuationConfirm({
  visible,
  onConfirm,
  onCancel,
  expectedPasscode = APP_CONFIG.EVACUATION_CONFIRM_PASSCODE,
}: UseEvacuationConfirmOptions) {
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!visible) {
      setPasscode('');
      setError(null);
      setIsSubmitting(false);
    }
  }, [visible]);

  const updatePasscode = useCallback((value: string) => {
    setPasscode(sanitizePasscodeInput(value));
    setError(null);
  }, []);

  const submit = useCallback(async (): Promise<boolean> => {
    if (isSubmitting) {
      return false;
    }

    const validation = validateEvacuationPasscode(passcode, expectedPasscode);
    if (!validation.valid) {
      setError(validation.message);
      return false;
    }

    setError(null);
    setIsSubmitting(true);
    try {
      await onConfirm();
      return true;
    } finally {
      setIsSubmitting(false);
    }
  }, [expectedPasscode, isSubmitting, onConfirm, passcode]);

  const cancel = useCallback(() => {
    if (isSubmitting) {
      return;
    }
    setPasscode('');
    setError(null);
    onCancel();
  }, [isSubmitting, onCancel]);

  return {
    passcode,
    error,
    isSubmitting,
    expectedPasscode,
    updatePasscode,
    submit,
    cancel,
  };
}
