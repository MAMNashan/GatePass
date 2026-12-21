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

const STORAGE_KEY = 'gatepass-auth-session';

const user: AuthUser = {
  id: 'user-alex',
  email: 'alex@example.com',
  name: 'Alex',
  role: 'worker',
};

const managerUser: AuthUser = {
  id: 'user-site-manager',
  email: 'site.manager@example.com',
  name: 'Site Manager',
  role: 'manager',
};

const tokens: AuthTokens = {
  accessToken: 'access-token',
  refreshToken: 'refresh-token',
  tokenType: 'Bearer',
  expiresIn: 900,
};

const updatedTokens: AuthTokens = {
  ...tokens,
  accessToken: 'updated-access-token',
  refreshToken: 'updated-refresh-token',
  expiresIn: 1_800,
};

describe('useAuthStore session state and persistence', () => {
  beforeEach(() => {
    jest.mocked(AsyncStorage.getItem).mockReset().mockResolvedValue(null);
    jest.mocked(AsyncStorage.setItem).mockReset().mockResolvedValue(undefined);
    jest
      .mocked(AsyncStorage.removeItem)
      .mockReset()
      .mockResolvedValue(undefined);
    useAuthStore.setState({
      user: null,
      role: null,
      tokens: null,
      isRestoring: true,
    });
    jest.mocked(AsyncStorage.setItem).mockClear();
  });

  test('starts signed out and waiting for explicit session restoration', () => {
    expect(useAuthStore.getState()).toMatchObject({
      user: null,
      role: null,
      tokens: null,
      isRestoring: true,
    });
    expect(AsyncStorage.getItem).not.toHaveBeenCalled();
  });

  test('setSession updates and persists user, role, and tokens', () => {
    useAuthStore.getState().setSession(managerUser, tokens);

    expect(useAuthStore.getState()).toMatchObject({
      user: managerUser,
      role: 'manager',
      tokens,
    });
    expect(AsyncStorage.setItem).toHaveBeenCalledTimes(1);
    expect(AsyncStorage.setItem).toHaveBeenCalledWith(
      STORAGE_KEY,
      JSON.stringify({
        state: { user: managerUser, role: 'manager', tokens },
        version: 0,
      }),
    );
  });

  test('setTokens replaces only tokens and persists the updated session', () => {
    useAuthStore.getState().setSession(user, tokens);
    useAuthStore.getState().setTokens(updatedTokens);

    expect(useAuthStore.getState().user).toEqual(user);
    expect(useAuthStore.getState().role).toBe('worker');
    expect(useAuthStore.getState().tokens).toEqual(updatedTokens);
    const savedValue = jest.mocked(AsyncStorage.setItem).mock.calls.at(-1)?.[1];
    expect(savedValue).toBe(
      JSON.stringify({
        state: { user, role: 'worker', tokens: updatedTokens },
        version: 0,
      }),
    );
  });

  test('clearSession clears and persists all session fields', () => {
    useAuthStore.getState().setSession(user, tokens);
    useAuthStore.getState().clearSession();

    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().role).toBeNull();
    expect(useAuthStore.getState().tokens).toBeNull();
    const savedValue = jest.mocked(AsyncStorage.setItem).mock.calls.at(-1)?.[1];
    expect(savedValue).toBe(
      JSON.stringify({
        state: { user: null, role: null, tokens: null },
        version: 0,
      }),
    );
  });

  test('restoreSession loads persisted user, role, and tokens and completes restoration', async () => {
    jest.mocked(AsyncStorage.getItem).mockResolvedValue(
      JSON.stringify({
        state: { user: managerUser, role: 'manager', tokens },
        version: 0,
      }),
    );
    useAuthStore.setState({ isRestoring: false });

    const restore = useAuthStore.getState().restoreSession();
    expect(useAuthStore.getState().isRestoring).toBe(true);

    await restore;

    expect(AsyncStorage.getItem).toHaveBeenCalledWith(STORAGE_KEY);
    expect(useAuthStore.getState()).toMatchObject({
      user: managerUser,
      role: 'manager',
      tokens,
      isRestoring: false,
    });
  });

  test('restoreSession defaults role to worker for legacy sessions without a saved role', async () => {
    jest.mocked(AsyncStorage.getItem).mockResolvedValue(
      JSON.stringify({
        state: {
          user: { id: 'user-legacy', email: 'legacy@example.com', name: 'Legacy' },
          tokens,
        },
        version: 0,
      }),
    );

    await useAuthStore.getState().restoreSession();

    expect(useAuthStore.getState()).toMatchObject({
      role: 'worker',
      isRestoring: false,
    });
  });

  test('coalesces concurrent restoration requests into one storage read', async () => {
    let resolveRead!: (value: string | null) => void;
    jest.mocked(AsyncStorage.getItem).mockImplementation(
      () =>
        new Promise(resolve => {
          resolveRead = resolve;
        }),
    );

    const firstRestore = useAuthStore.getState().restoreSession();
    const secondRestore = useAuthStore.getState().restoreSession();

    expect(secondRestore).toBe(firstRestore);
    expect(AsyncStorage.getItem).toHaveBeenCalledTimes(1);
    expect(useAuthStore.getState().isRestoring).toBe(true);

    resolveRead(
      JSON.stringify({
        state: { user, role: 'worker', tokens },
        version: 0,
      }),
    );
    await Promise.all([firstRestore, secondRestore]);

    expect(useAuthStore.getState()).toMatchObject({
      user,
      role: 'worker',
      tokens,
      isRestoring: false,
    });
  });

  test('clears a stale session and completes restoration after a storage read error', async () => {
    useAuthStore.getState().setSession(user, tokens);
    jest
      .mocked(AsyncStorage.getItem)
      .mockRejectedValueOnce(new Error('Session read failed'));

    await expect(
      useAuthStore.getState().restoreSession(),
    ).resolves.toBeUndefined();

    expect(useAuthStore.getState()).toMatchObject({
      user: null,
      role: null,
      tokens: null,
      isRestoring: false,
    });
  });
});
