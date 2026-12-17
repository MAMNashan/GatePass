import { useCallback, useState } from 'react';
import { AppApiError } from '../api/api-error';

export interface ErrorSheetState {
  error: AppApiError | null;
  isErrorSheetVisible: boolean;
  /** Sets the error and opens the bottom sheet. */
  showError: (error: AppApiError) => void;
  /** Clears the error and closes the sheet (e.g. when the user edits input). */
  clearError: () => void;
  /** Closes the sheet but keeps the inline error visible. */
  dismissErrorSheet: () => void;
}

/** Shared error + bottom-sheet state for the sign-in screens. */
export function useErrorSheet(): ErrorSheetState {
  const [error, setError] = useState<AppApiError | null>(null);
  const [isErrorSheetVisible, setIsErrorSheetVisible] = useState(false);

  const showError = useCallback((nextError: AppApiError) => {
    setError(nextError);
    setIsErrorSheetVisible(true);
  }, []);

  const clearError = useCallback(() => {
    setError(null);
    setIsErrorSheetVisible(false);
  }, []);

  const dismissErrorSheet = useCallback(() => {
    setIsErrorSheetVisible(false);
  }, []);

  return {
    error,
    isErrorSheetVisible,
    showError,
    clearError,
    dismissErrorSheet,
  };
}
