import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { AuthTokens, AuthUser, UserRole } from '../types/auth';

export interface AuthState {
  user: AuthUser | null;
  role: UserRole | null;
  tokens: AuthTokens | null;
  isRestoring: boolean;
  setSession: (user: AuthUser, tokens: AuthTokens) => void;
  setTokens: (tokens: AuthTokens) => void;
  clearSession: () => void;
  restoreSession: () => Promise<void>;
}

let restorePromise: Promise<void> | null = null;

function resolveRestoredRole(
  role: UserRole | null | undefined,
  user: AuthUser | null | undefined,
): UserRole | null {
  if (role === 'manager' || role === 'worker') {
    return role;
  }
  if (!user) {
    return null;
  }
  return user.role === 'manager' ? 'manager' : 'worker';
}

export const useAuthStore = create<AuthState>()(
  persist(
    set => ({
      user: null,
      role: null,
      tokens: null,
      isRestoring: true,

      setSession: (user, tokens) => {
        set({ user, role: user.role, tokens });
      },

      setTokens: tokens => {
        set({ tokens });
      },

      clearSession: () => {
        set({ user: null, role: null, tokens: null });
      },

      restoreSession: () => {
        if (restorePromise) {
          return restorePromise;
        }

        set({ isRestoring: true });
        restorePromise = (async () => {
          try {
            await useAuthStore.persist.rehydrate();
          } finally {
            set({ isRestoring: false });
            restorePromise = null;
          }
        })();
        return restorePromise;
      },
    }),
    {
      name: 'gatepass-auth-session',
      storage: createJSONStorage(() => AsyncStorage),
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
            isRestoring: false,
          });
          return;
        }
        const restoredRole = resolveRestoredRole(state?.role, state?.user);
        useAuthStore.setState({
          role: restoredRole,
          isRestoring: false,
        });
      },
    },
  ),
);
