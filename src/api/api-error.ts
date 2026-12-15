import axios from 'axios';

export interface AppApiError {
  code: string;
  message: string;
  status: number | null;
  isRetryable: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isAppApiError(value: unknown): value is AppApiError {
  return (
    isRecord(value) &&
    typeof value.code === 'string' &&
    typeof value.message === 'string' &&
    (typeof value.status === 'number' || value.status === null) &&
    typeof value.isRetryable === 'boolean'
  );
}

export function mapApiError(error: unknown): AppApiError {
  if (isAppApiError(error)) {
    return error;
  }

  if (axios.isAxiosError(error)) {
    const status = error.response?.status ?? null;
    const responseBody = error.response?.data;
    const code =
      isRecord(responseBody) && typeof responseBody.code === 'string'
        ? responseBody.code
        : status === null
        ? 'network_error'
        : 'http_error';
    const message =
      isRecord(responseBody) && typeof responseBody.message === 'string'
        ? responseBody.message
        : status === null
        ? error.message || 'A network error occurred.'
        : `Request failed with status ${status}.`;
    const isCancelled = error.code === 'ERR_CANCELED';

    return {
      code,
      message,
      status,
      isRetryable: isCancelled
        ? false
        : status === null || status === 408 || status === 429 || status >= 500,
    };
  }

  return {
    code: 'unexpected_error',
    message:
      error instanceof Error ? error.message : 'An unexpected error occurred.',
    status: null,
    isRetryable: false,
  };
}
