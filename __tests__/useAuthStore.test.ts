import AsyncStorage from '@react-native-async-storage/async-storage';
import { AuthTokens, AuthUser } from '../src/types/auth';
import { useAuthStore } from '../src/store/use-auth-store';

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => undefined),
    removeItem: jest.fn(async () => undefined),
  },
}));

const user: AuthUser = {
  id: 'user-alex',
  email: 'alex@example.com',
  name: 'Alex',
};

const tokens: AuthTokens = {
  accessToken: 'access-token',
  refreshToken: 'refresh-token',
  tokenType: 'Bearer',
  expiresIn: 900,
};

describe('auth session persistence', () => {
  beforeEach(() => {
    useAuthStore.setState({
      user: null,
      tokens: null,
      isRestoring: true,
    });
    jest.mocked(AsyncStorage.getItem).mockReset().mockResolvedValue(null);
    jest.mocked(AsyncStorage.setItem).mockReset().mockResolvedValue(undefined);
    jest
      .mocked(AsyncStorage.removeItem)
      .mockReset()
      .mockResolvedValue(undefined);
  });

  test('persists user and tokens after OTP login', () => {
    useAuthStore.getState().setSession(user, tokens);

    const savedValue = jest.mocked(AsyncStorage.setItem).mock.calls.at(-1)?.[1];
    expect(savedValue).toBeDefined();
    expect(JSON.parse(savedValue ?? '{}')).toMatchObject({
      state: { user, tokens },
    });
  });

  test('restores a saved session from AsyncStorage', async () => {
    jest.mocked(AsyncStorage.getItem).mockResolvedValue(
      JSON.stringify({
        state: { user, tokens },
        version: 0,
      }),
    );

    await useAuthStore.getState().restoreSession();

    expect(useAuthStore.getState().user).toEqual(user);
    expect(useAuthStore.getState().tokens).toEqual(tokens);
    expect(useAuthStore.getState().isRestoring).toBe(false);
  });

  test('clears and persists a cleared session on logout', () => {
    useAuthStore.getState().setSession(user, tokens);
    useAuthStore.getState().clearSession();

    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().tokens).toBeNull();
    const savedValue = jest.mocked(AsyncStorage.setItem).mock.calls.at(-1)?.[1];
    expect(JSON.parse(savedValue ?? '{}')).toMatchObject({
      state: { user: null, tokens: null },
    });
  });
});
