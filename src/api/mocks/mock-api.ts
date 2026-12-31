import axios, { InternalAxiosRequestConfig } from 'axios';
import AxiosMockAdapter from 'axios-mock-adapter';
import { APP_CONFIG } from '../../constants/config';
import {
  authenticationRepository,
  cacheProfileRecord,
  ensureDatabaseSeeded,
  profileRepository,
  toAuthUser,
  toEmployeeProfile,
} from '../../db';
import { mapApiError } from '../api-error';
import { useAuthStore } from '../../store/use-auth-store';
import { createSeedNotifications } from '../../store/use-notification-store';
import { NotificationsApiResponse } from '../../types/notification';
import { SiteLeadAttendanceApiResponse } from '../../types/site-lead';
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
const otpRequestsByEmail = new Map<string, string>();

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

function buildFallbackProfileInput(email: string) {
  const [localPart = 'gatepass-user'] = email.split('@');
  const sanitized = localPart.replace(/[^a-z0-9]/gu, '-');
  const name = localPart
    .split(/[._-]/u)
    .filter(Boolean)
    .map(part => `${part[0]?.toUpperCase() ?? ''}${part.slice(1)}`)
    .join(' ');
  const role = resolveUserRole(email);
  const workerPrefix = role === 'manager' ? 'M' : 'W';
  const suffix = sanitized.slice(0, 6).toUpperCase() || '999';

  return {
    profileId: `user-${sanitized}`,
    workerId: `${workerPrefix}-${suffix}`,
    email,
    name: name || 'GatePass User',
    role,
    jobTitle: role === 'manager' ? 'Site Manager' : 'Site Worker',
    department: role === 'manager' ? 'Site Management' : 'Site Operations',
    siteId: APP_CONFIG.CURRENT_SITE_ID,
    active: true,
  };
}

async function resolveOrCreateDbUser(email: string): Promise<AuthUser> {
  await ensureDatabaseSeeded();
  const existing = await profileRepository.findByEmail(email);
  if (existing) {
    cacheProfileRecord(existing);
    return toAuthUser(existing);
  }

  const created = await profileRepository.upsertProfile(
    buildFallbackProfileInput(email),
  );
  cacheProfileRecord(created);
  return toAuthUser(created);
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
  const requestId = `otp-${Date.now().toString(36)}-${requestSequence.toString(
    36,
  )}`;
  otpRequestsByEmail.set(email, requestId);
  const response: RequestOtpResponse = {
    requestId,
    expiresIn: 300,
  };
  return [200, response];
});

mockApiAdapter.onPost('/auth/verify-otp').reply(async config => {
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

  const user = await resolveOrCreateDbUser(email);
  const tokens = createTokens();
  await authenticationRepository.createSession({
    profileId: user.id,
    email: user.email,
    role: user.role,
    tokens,
    otpRequestId: otpRequestsByEmail.get(email) ?? null,
  });

  const response: VerifyOtpResponse = {
    user,
    tokens,
  };
  return [200, response];
});

mockApiAdapter.onPost('/auth/refresh').reply(async config => {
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
  await authenticationRepository.rotateTokens(body.refreshToken, response);
  return [200, response];
});

mockApiAdapter.onGet('/workers/me').reply(async () => {
  await ensureDatabaseSeeded();
  const signedInEmail = useAuthStore.getState().user?.email;
  const profile =
    (signedInEmail
      ? await profileRepository.findByEmail(signedInEmail)
      : null) ?? (await profileRepository.findByWorkerId('W001'));

  if (!profile) {
    return [
      404,
      createError('validation_error', 'Worker profile not found in local DB.'),
    ];
  }

  const response: WorkerResponse = toEmployeeProfile(profile);
  return [200, response];
});

mockApiAdapter.onPost('/site-lead/attendance').reply(async config => {
  const body = readRequestBody(config.data);
  const entryId = typeof body?.entryId === 'string' ? body.entryId.trim() : '';
  const workerId =
    typeof body?.workerId === 'string' ? body.workerId.trim() : '';
  const gateId = typeof body?.gateId === 'string' ? body.gateId.trim() : '';
  const action = body?.action;
  const timestamp =
    typeof body?.timestamp === 'number' && Number.isFinite(body.timestamp)
      ? body.timestamp
      : Date.now();

  if (
    !entryId ||
    !workerId ||
    !gateId ||
    (action !== 'CHECK_IN' && action !== 'CHECK_OUT')
  ) {
    return [
      422,
      createError(
        'validation_error',
        'Invalid Site Lead attendance submission payload.',
      ),
    ];
  }

  const response: SiteLeadAttendanceApiResponse = {
    entryId,
    workerId,
    action,
    gateId,
    recordedAt: timestamp,
    status: 'RECORDED',
  };
  return [200, response];
});

mockApiAdapter.onGet('/notifications').reply(async () => {
  const now = Date.now();
  const response: NotificationsApiResponse = {
    notifications: createSeedNotifications(now),
    fetchedAt: now,
  };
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
