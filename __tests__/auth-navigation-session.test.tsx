import AsyncStorage from '@react-native-async-storage/async-storage';
import React from 'react';
import { BackHandler } from 'react-native';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { logout } from '../src/api/services/auth-service';
import { RootNavigator } from '../src/navigation/root-navigator';
import {
  AUTH_SESSION_STORAGE_KEY,
  useAuthStore,
  validatePersistedSession,
} from '../src/store/use-auth-store';
import { AuthTokens, AuthUser } from '../src/types/auth';

const mockStorage = new Map<string, string>();

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (key: string) => mockStorage.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => {
      mockStorage.set(key, value);
    }),
    removeItem: jest.fn(async (key: string) => {
      mockStorage.delete(key);
    }),
    clear: jest.fn(async () => {
      mockStorage.clear();
    }),
  },
}));

jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  NetInfoStateType: {
    none: 'none',
    wifi: 'wifi',
    cellular: 'cellular',
  },
  NetInfoCellularGeneration: {
    '2g': '2g',
    '3g': '3g',
  },
  default: {
    fetch: jest.fn(async () => ({
      type: 'wifi',
      isConnected: true,
      isInternetReachable: true,
      details: null,
    })),
    refresh: jest.fn(async () => ({
      type: 'wifi',
      isConnected: true,
      isInternetReachable: true,
      details: null,
    })),
    addEventListener: jest.fn(() => jest.fn()),
  },
}));

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

jest.mock('react-native-qrcode-svg', () => {
  const ReactLib = require('react');
  const { View } = require('react-native');
  return (props: Record<string, unknown>) =>
    ReactLib.createElement(View, { testID: 'qr-code', ...props });
});

jest.mock('react-native-vision-camera', () => {
  const ReactLib = require('react');
  const { View } = require('react-native');
  return {
    Camera: () => ReactLib.createElement(View),
    useCameraDevice: () => ({ id: 'back' }),
    useCameraPermission: () => ({
      hasPermission: true,
      requestPermission: jest.fn(async () => true),
    }),
    useCodeScanner: jest.fn(() => ({})),
  };
});

jest.mock('mqtt', () => ({
  __esModule: true,
  default: {
    connect: jest.fn(() => ({
      connected: false,
      reconnecting: false,
      on: jest.fn(),
      subscribe: jest.fn(),
      publish: jest.fn(),
      reconnect: jest.fn(),
      removeAllListeners: jest.fn(),
      end: jest.fn(),
    })),
  },
}));

const WORKER_USER: AuthUser = {
  id: 'user-alex',
  email: 'alex@example.com',
  name: 'Alex Perera',
  role: 'worker',
};

const VALID_TOKENS: AuthTokens = {
  accessToken: 'mock-access-token-123',
  refreshToken: 'mock-refresh-token-123',
  tokenType: 'Bearer',
  expiresIn: 900,
};

function ConnectedRootHarness() {
  const isRestoring = useAuthStore(state => state.isRestoring);
  const user = useAuthStore(state => state.user);
  const role = useAuthStore(state => state.role ?? state.user?.role ?? 'worker');

  return (
    <RootNavigator
      isRestoring={isRestoring}
      isAuthenticated={user !== null}
      role={role}
      isOnline
      mqttStatus="connected"
      isEvacuationLockedForManager={false}
      onTriggerEvacuation={async () => undefined}
    />
  );
}

describe('W3-10 Auth vs. Main navigation flows and persistent session restoration', () => {
  beforeEach(() => {
    mockStorage.clear();
    jest.mocked(AsyncStorage.getItem).mockImplementation(async (key: string) => {
      return mockStorage.get(key) ?? null;
    });
    jest.mocked(AsyncStorage.removeItem).mockClear();
    useAuthStore.setState({
      user: null,
      role: null,
      tokens: null,
      sessionExpiresAt: null,
      isRestoring: true,
      lastRestoreFailure: null,
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('signed-out cold start restores cleanly into AuthNavigator (never MainNavigator)', async () => {
    render(<ConnectedRootHarness />);
    expect(screen.getByTestId('session-bootstrap-gate')).toBeTruthy();
    expect(screen.queryByTestId('auth-navigator')).toBeNull();
    expect(screen.queryByTestId('main-navigator')).toBeNull();

    await act(async () => {
      await useAuthStore.getState().restoreSession();
    });

    expect(screen.getByTestId('auth-navigator')).toBeTruthy();
    expect(screen.queryByTestId('main-navigator')).toBeNull();
    expect(screen.getByText('Continue with email')).toBeTruthy();
  });

  test('valid persisted session restores straight into MainNavigator without ever flashing Login', async () => {
    const futureExpiry = Date.now() + 10 * 60_000;
    const storedEnvelope = JSON.stringify({
      state: {
        user: WORKER_USER,
        role: WORKER_USER.role,
        tokens: VALID_TOKENS,
        sessionExpiresAt: futureExpiry,
      },
      version: 0,
    });

    let resolveStorageRead: ((value: string | null) => void) | null = null;
    jest.mocked(AsyncStorage.getItem).mockImplementationOnce(
      () =>
        new Promise<string | null>(resolve => {
          resolveStorageRead = resolve;
        }),
    );

    render(<ConnectedRootHarness />);
    let restoreTask: Promise<void> | null = null;
    act(() => {
      restoreTask = useAuthStore.getState().restoreSession();
    });

    // While restoring, only the bootstrap gate renders (Login never flashes).
    expect(screen.getByTestId('session-bootstrap-gate')).toBeTruthy();
    expect(screen.queryByTestId('auth-navigator')).toBeNull();
    expect(screen.queryByText('Continue with email')).toBeNull();

    await act(async () => {
      resolveStorageRead?.(storedEnvelope);
      await restoreTask;
    });

    expect(screen.getByTestId('main-navigator')).toBeTruthy();
    expect(screen.queryByTestId('auth-navigator')).toBeNull();
    expect(screen.queryByTestId('session-bootstrap-gate')).toBeNull();
    expect(useAuthStore.getState().user?.email).toBe('alex@example.com');
  });

  test('expired persisted session is cleared from storage and falls back to AuthNavigator', async () => {
    const expiredEnvelope = JSON.stringify({
      state: {
        user: WORKER_USER,
        role: WORKER_USER.role,
        tokens: VALID_TOKENS,
        sessionExpiresAt: Date.now() - 60_000,
      },
      version: 0,
    });
    mockStorage.set(AUTH_SESSION_STORAGE_KEY, expiredEnvelope);

    render(<ConnectedRootHarness />);

    await act(async () => {
      await useAuthStore.getState().restoreSession();
    });

    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().lastRestoreFailure).toBe('EXPIRED');
    expect(mockStorage.has(AUTH_SESSION_STORAGE_KEY)).toBe(false);
    expect(screen.getByTestId('auth-navigator')).toBeTruthy();
    expect(screen.queryByTestId('main-navigator')).toBeNull();
  });

  test('corrupted persisted session JSON or malformed fields clear storage and fall back to AuthNavigator', async () => {
    expect(
      validatePersistedSession({ user: { id: 'u1' }, tokens: null }),
    ).toEqual({
      valid: false,
      reason: 'CORRUPTED',
    });

    mockStorage.set(AUTH_SESSION_STORAGE_KEY, '{corrupted-json');

    render(<ConnectedRootHarness />);

    await act(async () => {
      await useAuthStore.getState().restoreSession();
    });

    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().lastRestoreFailure).toBe('CORRUPTED');
    expect(mockStorage.has(AUTH_SESSION_STORAGE_KEY)).toBe(false);
    expect(screen.getByTestId('auth-navigator')).toBeTruthy();
    expect(screen.queryByTestId('main-navigator')).toBeNull();
  });

  test('logout clears persisted session and transitions cleanly back to AuthNavigator', async () => {
    useAuthStore.getState().setSession(WORKER_USER, VALID_TOKENS);
    mockStorage.set(
      AUTH_SESSION_STORAGE_KEY,
      JSON.stringify({
        state: {
          user: WORKER_USER,
          role: WORKER_USER.role,
          tokens: VALID_TOKENS,
          sessionExpiresAt: Date.now() + 60_000,
        },
        version: 0,
      }),
    );

    render(<ConnectedRootHarness />);
    expect(screen.getByTestId('main-navigator')).toBeTruthy();

    await act(async () => {
      await logout();
    });

    await waitFor(() => {
      expect(screen.getByTestId('auth-navigator')).toBeTruthy();
    });
    expect(screen.queryByTestId('main-navigator')).toBeNull();
    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().tokens).toBeNull();
    expect(mockStorage.has(AUTH_SESSION_STORAGE_KEY)).toBe(false);
  });

  test('authenticated MainNavigator blocks hardware back from returning to Login and handles overlay back cleanly', () => {
    const backListeners: Array<() => boolean> = [];
    jest
      .spyOn(BackHandler, 'addEventListener')
      .mockImplementation((_eventName, handler) => {
        backListeners.push(handler as () => boolean);
        return { remove: jest.fn() };
      });

    useAuthStore.getState().setSession(WORKER_USER, VALID_TOKENS);
    render(<ConnectedRootHarness />);

    expect(screen.getByTestId('main-navigator')).toBeTruthy();

    // Open Notification Centre from WorkerPass header.
    fireEvent.press(screen.getByTestId('notification-bell-button'));
    expect(screen.getByTestId('notification-centre-screen')).toBeTruthy();

    // Hardware back closes Notification Centre back to My Pass.
    act(() => {
      const latestHandler = backListeners[backListeners.length - 1];
      expect(latestHandler()).toBe(true);
    });
    expect(screen.queryByTestId('notification-centre-screen')).toBeNull();
    expect(screen.getByTestId('main-navigator')).toBeTruthy();

    // Hardware back on authenticated root tab is consumed and never shows AuthNavigator.
    act(() => {
      const latestHandler = backListeners[backListeners.length - 1];
      expect(latestHandler()).toBe(true);
    });
    expect(screen.getByTestId('main-navigator')).toBeTruthy();
    expect(screen.queryByTestId('auth-navigator')).toBeNull();
  });
});
