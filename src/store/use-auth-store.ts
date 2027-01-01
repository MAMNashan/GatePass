import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist, StateStorage } from 'zustand/middleware';
import { AuthTokens, AuthUser, UserRole } from '../types/auth';

export const AUTH_SESSION_STORAGE_KEY = 'gatepass-auth-session';

export type SessionRestoreFailureReason = 'EMPTY' | 'EXPIRED' | 'CORRUPTED';

export type ValidatedPersistedSession =
  | {
      valid: true;
      user: AuthUser;
      role: UserRole;
      tokens: AuthTokens;
      sessionExpiresAt: number | null;
    }
  | {
      valid: false;
      reason: SessionRestoreFailureReason;
    };

export interface AuthState {
  user: AuthUser | null;
  role: UserRole | null;
  tokens: AuthTokens | null;
  sessionExpiresAt: number | null;
  isRestoring: boolean;
  lastRestoreFailure: SessionRestoreFailureReason | null;
  setSession: (user: AuthUser, tokens: AuthTokens, now?: number) => void;
  setTokens: (tokens: AuthTokens, now?: number) => void;
  clearSession: () => void;
  restoreSession: () => Promise<void>;
}

let restorePromise: Promise<void> | null = null;
/** Prevents internal restoration flag updates from overwriting saved AsyncStorage data. */
let suppressPersistWrites = false;

const guardedAuthStorage: StateStorage = {
  getItem: (name: string) => AsyncStorage.getItem(name),
  setItem: (name: string, value: string) => {
    if (suppressPersistWrites) {
      return;
    }
    return AsyncStorage.setItem(name, value);
  },
  removeItem: (name: string) => AsyncStorage.removeItem(name),
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isValidUserRole(value: unknown): value is UserRole {
  return value === 'worker' || value === 'manager';
}

function computeSessionExpiresAt(
  tokens: AuthTokens,
  now: number = Date.now(),
): number {
  return now + Math.max(0, tokens.expiresIn) * 1_000;
}

/**
 * Strictly validates a persisted auth session snapshot before allowing entry
 * into the authenticated Main flow. Rejects malformed, partial, or expired data.
 */
export function validatePersistedSession(
  candidate: unknown,
  now: number = Date.now(),
): ValidatedPersistedSession {
  if (candidate === null || candidate === undefined) {
    return { valid: false, reason: 'EMPTY' };
  }

  if (!isRecord(candidate)) {
    return { valid: false, reason: 'CORRUPTED' };
  }

  const rawUser = candidate.user;
  const rawRole = candidate.role;
  const rawTokens = candidate.tokens;
  const rawExpiresAt = candidate.sessionExpiresAt;

  if (
    rawUser == null &&
    rawTokens == null &&
    rawRole == null &&
    rawExpiresAt == null
  ) {
    return { valid: false, reason: 'EMPTY' };
  }

  if (!isRecord(rawUser) || !isRecord(rawTokens)) {
    return { valid: false, reason: 'CORRUPTED' };
  }

  if (
    !isNonEmptyString(rawUser.id) ||
    !isNonEmptyString(rawUser.email) ||
    !isNonEmptyString(rawUser.name) ||
    (rawUser.role !== undefined && !isValidUserRole(rawUser.role))
  ) {
    return { valid: false, reason: 'CORRUPTED' };
  }

  if (
    !isNonEmptyString(rawTokens.accessToken) ||
    !isNonEmptyString(rawTokens.refreshToken) ||
    rawTokens.tokenType !== 'Bearer' ||
    typeof rawTokens.expiresIn !== 'number' ||
    !Number.isFinite(rawTokens.expiresIn) ||
    rawTokens.expiresIn <= 0
  ) {
    return { valid: false, reason: 'CORRUPTED' };
  }

  const rawTokenExpiresAt = rawTokens.expiresAt;
  const candidateExpiresAt =
    rawExpiresAt !== undefined && rawExpiresAt !== null
      ? rawExpiresAt
      : rawTokenExpiresAt;

  if (
    candidateExpiresAt !== undefined &&
    candidateExpiresAt !== null &&
    (typeof candidateExpiresAt !== 'number' ||
      !Number.isFinite(candidateExpiresAt))
  ) {
    return { valid: false, reason: 'CORRUPTED' };
  }

  const sessionExpiresAt =
    typeof candidateExpiresAt === 'number' ? candidateExpiresAt : null;

  if (sessionExpiresAt !== null && sessionExpiresAt <= now) {
    return { valid: false, reason: 'EXPIRED' };
  }

  if (rawRole !== undefined && rawRole !== null && !isValidUserRole(rawRole)) {
    return { valid: false, reason: 'CORRUPTED' };
  }

  const resolvedUserRole: UserRole = isValidUserRole(rawUser.role)
    ? rawUser.role
    : 'worker';
  const resolvedRole: UserRole = isValidUserRole(rawRole)
    ? rawRole
    : resolvedUserRole;

  return {
    valid: true,
    user: {
      id: rawUser.id.trim(),
      email: rawUser.email.trim(),
      name: rawUser.name.trim(),
      role: resolvedUserRole,
    },
    role: resolvedRole,
    tokens: {
      accessToken: rawTokens.accessToken,
      refreshToken: rawTokens.refreshToken,
      tokenType: 'Bearer',
      expiresIn: rawTokens.expiresIn,
      ...(typeof rawTokenExpiresAt === 'number'
        ? { expiresAt: rawTokenExpiresAt }
        : {}),
    },
    sessionExpiresAt,
  };
}

async function clearCorruptedOrExpiredStorage(): Promise<void> {
  try {
    await useAuthStore.persist.clearStorage();
  } catch {
    await AsyncStorage.removeItem(AUTH_SESSION_STORAGE_KEY).catch(
      () => undefined,
    );
  }
}

export const useAuthStore = create<AuthState>()(
  persist(
    set => ({
      user: null,
      role: null,
      tokens: null,
      sessionExpiresAt: null,
      isRestoring: true,
      lastRestoreFailure: null,

      setSession: (user, tokens, now = Date.now()) => {
        set({
          user,
          role: user.role,
          tokens,
          sessionExpiresAt: computeSessionExpiresAt(tokens, now),
          isRestoring: false,
          lastRestoreFailure: null,
        });
      },

      setTokens: (tokens, now = Date.now()) => {
        set({
          tokens,
          sessionExpiresAt: computeSessionExpiresAt(tokens, now),
        });
      },

      clearSession: () => {
        set({
          user: null,
          role: null,
          tokens: null,
          sessionExpiresAt: null,
          lastRestoreFailure: null,
        });
      },

      restoreSession: () => {
        if (restorePromise) {
          return restorePromise;
        }

        const setWithoutPersist = (partial: Partial<AuthState>): void => {
          suppressPersistWrites = true;
          try {
            set(partial);
          } finally {
            suppressPersistWrites = false;
          }
        };

        setWithoutPersist({ isRestoring: true, lastRestoreFailure: null });
        restorePromise = (async () => {
          try {
            const rawStored = await AsyncStorage.getItem(
              AUTH_SESSION_STORAGE_KEY,
            );

            if (rawStored === null) {
              setWithoutPersist({ lastRestoreFailure: null });
              return;
            }

            let parsedEnvelope: unknown;
            try {
              parsedEnvelope = JSON.parse(rawStored) as unknown;
            } catch {
              await clearCorruptedOrExpiredStorage();
              setWithoutPersist({
                user: null,
                role: null,
                tokens: null,
                sessionExpiresAt: null,
                lastRestoreFailure: 'CORRUPTED',
              });
              return;
            }

            const stateCandidate = isRecord(parsedEnvelope)
              ? 'state' in parsedEnvelope
                ? parsedEnvelope.state
                : parsedEnvelope
              : null;

            const validated = validatePersistedSession(stateCandidate);
            if (!validated.valid) {
              if (
                validated.reason === 'EXPIRED' ||
                validated.reason === 'CORRUPTED'
              ) {
                await clearCorruptedOrExpiredStorage();
              }
              setWithoutPersist({
                user: null,
                role: null,
                tokens: null,
                sessionExpiresAt: null,
                lastRestoreFailure:
                  validated.reason === 'EMPTY' ? null : validated.reason,
              });
              return;
            }

            setWithoutPersist({
              user: validated.user,
              role: validated.role,
              tokens: validated.tokens,
              sessionExpiresAt: validated.sessionExpiresAt,
              lastRestoreFailure: null,
            });
          } catch {
            await clearCorruptedOrExpiredStorage();
            setWithoutPersist({
              user: null,
              role: null,
              tokens: null,
              sessionExpiresAt: null,
              lastRestoreFailure: 'CORRUPTED',
            });
          } finally {
            setWithoutPersist({ isRestoring: false });
            restorePromise = null;
          }
        })();

        return restorePromise;
      },
    }),
    {
      name: AUTH_SESSION_STORAGE_KEY,
      storage: createJSONStorage(() => guardedAuthStorage),
      skipHydration: true,
      partialize: state => ({
        user: state.user,
        role: state.role,
        tokens: state.tokens,
      }),
      onRehydrateStorage: () => (state, error) => {
        if (error) {
          useAuthStore.setState({
            user: null,
            role: null,
            tokens: null,
            sessionExpiresAt: null,
            isRestoring: false,
            lastRestoreFailure: 'CORRUPTED',
          });
          return;
        }
        const validated = validatePersistedSession(state);
        if (!validated.valid) {
          useAuthStore.setState({
            user: null,
            role: null,
            tokens: null,
            sessionExpiresAt: null,
            isRestoring: false,
            lastRestoreFailure:
              validated.reason === 'EMPTY' ? null : validated.reason,
          });
          return;
        }
        useAuthStore.setState({
          user: validated.user,
          role: validated.role,
          tokens: validated.tokens,
          sessionExpiresAt: validated.sessionExpiresAt,
          isRestoring: false,
          lastRestoreFailure: null,
        });
      },
    },
  ),
);
