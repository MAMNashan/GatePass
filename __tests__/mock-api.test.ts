import { apiClient, MOCK_ERROR_EMAILS } from '../src/api/mocks/mock-api';
import {
  AuthTokens,
  RefreshTokenResponse,
  RequestOtpResponse,
  VerifyOtpResponse,
  WorkerResponse,
} from '../src/types/auth';

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => undefined),
    removeItem: jest.fn(async () => undefined),
  },
}));

describe('mock API', () => {
  test('requests an OTP and simulates validation and rate-limit errors', async () => {
    const success = await apiClient.post<RequestOtpResponse>(
      '/auth/request-otp',
      { email: 'alex@example.com' },
    );
    expect(success.data.requestId).toMatch(/^otp-/u);
    expect(success.data.expiresIn).toBe(300);

    await expect(
      apiClient.post('/auth/request-otp', {
        email: MOCK_ERROR_EMAILS.validation,
      }),
    ).rejects.toMatchObject({
      status: 400,
      code: 'validation_error',
      isRetryable: false,
    });

    await expect(
      apiClient.post('/auth/request-otp', {
        email: MOCK_ERROR_EMAILS.rateLimit,
      }),
    ).rejects.toMatchObject({
      status: 429,
      code: 'rate_limit_exceeded',
      isRetryable: true,
    });
  });

  test('verifies the test OTP and rejects invalid codes', async () => {
    const success = await apiClient.post<VerifyOtpResponse>(
      '/auth/verify-otp',
      { email: 'alex@example.com', otp: '123456' },
    );
    expect(success.data.user.email).toBe('alex@example.com');
    expect(success.data.tokens.tokenType).toBe('Bearer');

    await expect(
      apiClient.post('/auth/verify-otp', {
        email: 'alex@example.com',
        otp: '000000',
      }),
    ).rejects.toMatchObject({
      status: 401,
      code: 'invalid_otp',
      isRetryable: false,
    });
  });

  test('refreshes tokens and returns the current worker', async () => {
    const refreshed = await apiClient.post<RefreshTokenResponse>(
      '/auth/refresh',
      { refreshToken: 'mock-refresh-token' },
    );
    const tokens: AuthTokens = refreshed.data;
    expect(tokens.accessToken).toMatch(/^mock-access-/u);

    const worker = await apiClient.get<WorkerResponse>('/workers/me');
    expect(worker.data.workerId).toBe('W001');
    expect(worker.data.siteId).toBe('SITE-1');
  });
});
