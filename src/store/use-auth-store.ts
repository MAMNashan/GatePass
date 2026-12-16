import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { AuthTokens, AuthUser } from '../types/auth';

export interface AuthState {
  user: AuthUser | null;
  tokens: AuthTokens | null;
  isRestoring: boolean;
  setSession: (user: AuthUser, tokens: AuthTokens) => void;
  setTokens: (tokens: AuthTokens) => void;
  clearSession: () => void;
  restoreSession: () => Promise<void>;
}

let restorePromise: Promise<void> | null = null;

export const useAuthStore = create<AuthState>()(
  persist(
    set => ({
      user: null,
      tokens: null,
      isRestoring: true,

      setSession: (user, tokens) => {
        set({ user, tokens });
      },

      setTokens: tokens => {
        set({ tokens });
      },

      clearSession: () => {
        set({ user: null, tokens: null });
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
        tokens: state.tokens,
      }),
      onRehydrateStorage: () => (_state, error) => {
        if (error) {
          useAuthStore.setState({ user: null, tokens: null });
        }
        useAuthStore.setState({ isRestoring: false });
      },
    },
  ),
);
