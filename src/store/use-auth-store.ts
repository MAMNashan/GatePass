import { create } from 'zustand';
import { AuthTokens, AuthUser } from '../types/auth';

export interface AuthState {
  user: AuthUser | null;
  tokens: AuthTokens | null;
  setSession: (user: AuthUser, tokens: AuthTokens) => void;
  setTokens: (tokens: AuthTokens) => void;
  clearSession: () => void;
}

export const useAuthStore = create<AuthState>(set => ({
  user: null,
  tokens: null,

  setSession: (user, tokens) => {
    set({ user, tokens });
  },

  setTokens: tokens => {
    set({ tokens });
  },

  clearSession: () => {
    set({ user: null, tokens: null });
  },
}));
