import { AxiosError } from 'axios';
import { mapApiError } from '../src/api/api-error';
import {
  apiClient,
  MOCK_ERROR_REFRESH_TOKEN,
  mockApiAdapter,
} from '../src/api/mocks/mock-api';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  getCurrentWorker,
  logout,
  verifyOtp,
} from '../src/api/services/auth-service';
import { useAlarmStore } from '../src/store/use-alarm-store';
import { useAuthStore } from '../src/store/use-auth-store';
import { useGateStore } from '../src/store/use-gate-store';
import { ActivityLogEntry } from '../src/types/gatepass';

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => undefined),
    removeItem: jest.fn(async () => undefined),
  },
}));

const user = {
  id: 'user-alex',
  email: 'alex@example.com',
  name: 'Alex',
  role: 'worker' as const,
};

function setSession(accessToken: string, refreshToken: string): void {
  useAuthStore.getState().setSession(user, {
    accessToken,
    refreshToken,
    tokenType: 'Bearer',
    expiresIn: 900,
  });
}

describe('Axios auth interceptors', () => {
  beforeEach(() => {
    mockApiAdapter.resetHistory();
    useAuthStore.getState().clearSession();
  });

  test('adds the stored access token to requests', async () => {
    const response = await verifyOtp({
      email: 'alex@example.com',
      otp: '123456',
    });
    expect(useAuthStore.getState().tokens).toEqual(response.tokens);

    await getCurrentWorker();

    expect(mockApiAdapter.history.get[0]?.headers?.Authorization).toBe(
      `Bearer ${response.tokens.accessToken}`,
    );
  });

  test('shares one refresh across concurrent 401s and retries both requests', async () => {
    setSession('expired-access-token', 'valid-refresh-token');
    mockApiAdapter.onGet('/test/protected').reply(config => {
      if (config.headers?.Authorization === 'Bearer expired-access-token') {
        return [
          401,
          { code: 'unauthorized', message: 'Access token expired.' },
        ];
      }
      return [200, { ok: true }];
    });

    const [first, second] = await Promise.all([
      apiClient.get<{ ok: boolean }>('/test/protected'),
      apiClient.get<{ ok: boolean }>('/test/protected'),
    ]);

    expect(first.data.ok).toBe(true);
    expect(second.data.ok).toBe(true);
    expect(
      mockApiAdapter.history.post.filter(
        request => request.url === '/auth/refresh',
      ),
    ).toHaveLength(1);
    expect(useAuthStore.getState().tokens?.accessToken).toMatch(
      /^mock-access-/u,
    );
  });

  test('clears the session when refresh fails', async () => {
    setSession('expired-access-token', MOCK_ERROR_REFRESH_TOKEN);
    mockApiAdapter
      .onGet('/test/protected-failure')
      .reply(401, { code: 'unauthorized', message: 'Access token expired.' });

    await expect(
      apiClient.get('/test/protected-failure'),
    ).rejects.toMatchObject({
      code: 'invalid_refresh_token',
      status: 401,
      isRetryable: false,
    });
    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().tokens).toBeNull();
  });

  test('does not refresh more than once for a retried unauthorized request', async () => {
    setSession('expired-access-token', 'valid-refresh-token');
    mockApiAdapter
      .onGet('/test/still-unauthorized')
      .reply(401, { code: 'unauthorized', message: 'Access denied.' });

    await expect(
      apiClient.get('/test/still-unauthorized'),
    ).rejects.toMatchObject({
      code: 'unauthorized',
      status: 401,
      isRetryable: false,
    });

    expect(
      mockApiAdapter.history.post.filter(
        request => request.url === '/auth/refresh',
      ),
    ).toHaveLength(1);
    expect(mockApiAdapter.history.get).toHaveLength(2);
  });

  test('maps HTTP and network errors into AppApiError objects', async () => {
    await expect(
      verifyOtp({ email: 'alex@example.com', otp: '000000' }),
    ).rejects.toMatchObject({
      code: 'invalid_otp',
      message: 'The email code is invalid.',
      status: 401,
      isRetryable: false,
    });

    expect(mapApiError(new AxiosError('Network Error', 'ERR_NETWORK'))).toEqual(
      {
        code: 'network_error',
        message: 'Network Error',
        status: null,
        isRetryable: true,
      },
    );
  });
});

describe('logout', () => {
  const savedEntry: ActivityLogEntry = {
    id: 'W001-1',
    workerId: 'W001',
    siteId: 'SITE-1',
    action: 'CHECK_IN',
    timestamp: 1_700_000_000_000,
    result: 'ALLOWED',
  };

  test('clears the session and alarms but keeps attendance history', async () => {
    setSession('access-token', 'refresh-token');
    useAlarmStore.getState().receiveAlarm({ alarmId: 'ALARM001' });
    useGateStore.setState({ activityLog: [savedEntry] });
    expect(useAlarmStore.getState().activeAlarm).not.toBeNull();
    jest.mocked(AsyncStorage.removeItem).mockClear();

    await logout();

    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().tokens).toBeNull();
    expect(useAlarmStore.getState().activeAlarm).toBeNull();
    expect(AsyncStorage.removeItem).toHaveBeenCalledWith(
      'gatepass-auth-session',
    );
    expect(useGateStore.getState().activityLog).toEqual([savedEntry]);
  });
});
