import { useMemo } from 'react';
import { findCachedProfileByEmail } from '../db';
import { useAuthStore } from '../store/use-auth-store';
import { useGateStore } from '../store/use-gate-store';

/** Worker ID of the signed-in account, or null until its profile is known. */
export function useSignedInWorkerId(): string | null {
  const email = useAuthStore(state => state.user?.email);
  // Changes once the profile has loaded, which refreshes the lookup below.
  const loadedWorkerId = useGateStore(state => state.currentWorker.workerId);

  return useMemo(
    () =>
      email && loadedWorkerId
        ? findCachedProfileByEmail(email)?.workerId ?? null
        : null,
    [email, loadedWorkerId],
  );
}
