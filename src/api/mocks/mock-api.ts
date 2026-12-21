import axios, { InternalAxiosRequestConfig } from 'axios';
import AxiosMockAdapter from 'axios-mock-adapter';
import { SAMPLE_CURRENT_WORKER } from '../../constants/config';
import { mapApiError } from '../api-error';
import { useAuthStore } from '../../store/use-auth-store';
import {
  ApiErrorResponse,
  AuthTokens,
  AuthUser,
  RefreshTokenRequest,
  RefreshTokenResponse,
  RequestOtpResponse,
  UserRole,
  VerifyOtpResponse,
  WorkerResponse,
} from '../../types/auth';

export const MOCK_API_DELAY_MS = 450;

export const MOCK_ERROR_EMAILS = {
  validation: 'validation-error@example.com',
  rateLimit: 'rate-limit@example.com',
} as const;

export const MOCK_ERROR_REFRESH_TOKEN = 'invalid-refresh-token';

export const apiClient = axios.create({
  baseURL: 'https://api.gatepass.local',
  timeout: 10_000,
  headers: {
    'Content-Type': 'application/json',
  },
});

export const mockApiAdapter = new AxiosMockAdapter(apiClient, {
  delayResponse: MOCK_API_DELAY_MS,
});

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;
let requestSequence = 0;
let tokenSequence = 0;
let refreshPromise: Promise<AuthTokens> | null = null;

interface RetriableRequestConfig extends InternalAxiosRequestConfig {
  _authRetried?: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readRequestBody(data: unknown): Record<string, unknown> | null {
  let value = data;
  if (typeof data === 'string') {
    try {
      value = JSON.parse(data) as unknown;
    } catch {
      return null;
    }
  }
  return isRecord(value) ? value : null;
}

function readEmail(body: Record<string, unknown> | null): string {
  return typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
}

function isValidEmail(email: string): boolean {
  return EMAIL_PATTERN.test(email);
}

function createError(
  code: ApiErrorResponse['code'],
  message: string,
): ApiErrorResponse {
  return { code, message };
}

function createTokens(): AuthTokens {
  tokenSequence += 1;
  const tokenId = `${Date.now().toString(36)}-${tokenSequence.toString(36)}`;
  return {
    accessToken: `mock-access-${tokenId}`,
    refreshToken: `mock-refresh-${tokenId}`,
    tokenType: 'Bearer',
    expiresIn: 900,
  };
}

export function resolveUserRole(email: string): UserRole {
  return email.toLowerCase().includes('manager') ? 'manager' : 'worker';
}

function createUser(email: string): AuthUser {
  const [localPart = 'gatepass-user'] = email.split('@');
  const name = localPart
    .split(/[._-]/u)
    .filter(Boolean)
    .map(part => `${part[0]?.toUpperCase() ?? ''}${part.slice(1)}`)
    .join(' ');

  return {
    id: `user-${localPart.replace(/[^a-z0-9]/gu, '-')}`,
    email,
    name,
    role: resolveUserRole(email),
  };
}

mockApiAdapter.onPost('/auth/request-otp').reply(config => {
  const email = readEmail(readRequestBody(config.data));
  if (!isValidEmail(email) || email === MOCK_ERROR_EMAILS.validation) {
    return [
      400,
      createError('validation_error', 'Enter a valid email address.'),
    ];
  }

  if (email === MOCK_ERROR_EMAILS.rateLimit) {
    return [
      429,
      createError(
        'rate_limit_exceeded',
        'Too many OTP requests. Please try again later.',
      ),
    ];
  }

  requestSequence += 1;
  const response: RequestOtpResponse = {
    requestId: `otp-${Date.now().toString(36)}-${requestSequence.toString(36)}`,
    expiresIn: 300,
  };
  return [200, response];
});

mockApiAdapter.onPost('/auth/verify-otp').reply(config => {
  const body = readRequestBody(config.data);
  const email = readEmail(body);
  if (!isValidEmail(email)) {
    return [
      400,
      createError('validation_error', 'Enter a valid email address.'),
    ];
  }

  if (body?.otp !== '123456') {
    return [401, createError('invalid_otp', 'The email code is invalid.')];
  }

  const response: VerifyOtpResponse = {
    user: createUser(email),
    tokens: createTokens(),
  };
  return [200, response];
});

mockApiAdapter.onPost('/auth/refresh').reply(config => {
  const body = readRequestBody(config.data);
  if (typeof body?.refreshToken !== 'string' || !body.refreshToken.trim()) {
    return [
      401,
      createError(
        'invalid_refresh_token',
        'A valid refresh token is required.',
      ),
    ];
  }

  if (body.refreshToken === MOCK_ERROR_REFRESH_TOKEN) {
    return [
      401,
      createError(
        'invalid_refresh_token',
        'The refresh token is invalid or expired.',
      ),
    ];
  }

  const response: RefreshTokenResponse = createTokens();
  return [200, response];
});

mockApiAdapter.onGet('/workers/me').reply(() => {
  const response: WorkerResponse = SAMPLE_CURRENT_WORKER;
  return [200, response];
});

function isAuthEndpoint(url: string | undefined): boolean {
  return (
    url === '/auth/request-otp' ||
    url === '/auth/verify-otp' ||
    url === '/auth/refresh'
  );
}

function refreshTokens(refreshToken: string): Promise<AuthTokens> {
  if (!refreshPromise) {
    const request: RefreshTokenRequest = { refreshToken };
    refreshPromise = apiClient
      .post<RefreshTokenResponse>('/auth/refresh', request)
      .then(({ data }) => {
        useAuthStore.getState().setTokens(data);
        return data;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

apiClient.interceptors.request.use(config => {
  const accessToken = useAuthStore.getState().tokens?.accessToken;
  if (accessToken) {
    config.headers.set('Authorization', `Bearer ${accessToken}`);
  }
  return config;
});

apiClient.interceptors.response.use(
  response => response,
  async (error: unknown) => {
    if (!axios.isAxiosError(error)) {
      return Promise.reject(mapApiError(error));
    }

    const requestConfig = error.config as RetriableRequestConfig | undefined;
    if (
      error.response?.status !== 401 ||
      !requestConfig ||
      requestConfig._authRetried ||
      isAuthEndpoint(requestConfig.url)
    ) {
      return Promise.reject(mapApiError(error));
    }

    requestConfig._authRetried = true;
    const refreshToken = useAuthStore.getState().tokens?.refreshToken;
    if (!refreshToken) {
      useAuthStore.getState().clearSession();
      return Promise.reject(mapApiError(error));
    }

    try {
      const tokens = await refreshTokens(refreshToken);
      requestConfig.headers.set(
        'Authorization',
        `Bearer ${tokens.accessToken}`,
      );
      return await apiClient.request(requestConfig);
    } catch (refreshError) {
      useAuthStore.getState().clearSession();
      return Promise.reject(mapApiError(refreshError));
    }
  },
);
