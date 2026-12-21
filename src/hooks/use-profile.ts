import { useCallback, useState } from 'react';
import { logout } from '../api/services/auth-service';
import { BadgeTone } from '../components/status-badge';
import { useAuthStore } from '../store/use-auth-store';
import { useGateStore } from '../store/use-gate-store';
import { UserRole } from '../types/auth';
import { getInitials } from '../utils/get-initials';

export interface ProfileViewModel {
  initials: string;
  name: string;
  email: string;
  accountId: string;
  workerId: string;
  role: string;
  accessRole: UserRole;
  department: string;
  siteId: string;
  sessionLabel: string;
  sessionTone: BadgeTone;
  isLogoutSheetOpen: boolean;
  isLoggingOut: boolean;
  openLogoutSheet: () => void;
  closeLogoutSheet: () => void;
  confirmLogout: () => Promise<void>;
}

export function useProfile(): ProfileViewModel {
  const user = useAuthStore(state => state.user);
  const accessRole = useAuthStore(
    state => state.role ?? state.user?.role ?? 'worker',
  );
  const hasTokens = useAuthStore(state => state.tokens !== null);
  const currentWorker = useGateStore(state => state.currentWorker);
  const [isLogoutSheetOpen, setIsLogoutSheetOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const name = user?.name ?? currentWorker.name;
  const isSessionActive = user !== null && hasTokens;

  const openLogoutSheet = useCallback(() => setIsLogoutSheetOpen(true), []);
  const closeLogoutSheet = useCallback(() => setIsLogoutSheetOpen(false), []);

  const confirmLogout = useCallback(async () => {
    setIsLoggingOut(true);
    try {
      await logout();
    } catch (error) {
      console.error('Unable to clear the saved GatePass session.', error);
    } finally {
      setIsLoggingOut(false);
      setIsLogoutSheetOpen(false);
    }
  }, []);

  return {
    initials: getInitials(name) || 'GP',
    name,
    email: user?.email ?? '—',
    accountId: user?.id ?? '—',
    workerId: currentWorker.workerId,
    role: currentWorker.role,
    accessRole,
    department: currentWorker.department,
    siteId: currentWorker.siteId,
    sessionLabel: isSessionActive ? 'Signed in' : 'Signed out',
    sessionTone: isSessionActive ? 'success' : 'neutral',
    isLogoutSheetOpen,
    isLoggingOut,
    openLogoutSheet,
    closeLogoutSheet,
    confirmLogout,
  };
}
