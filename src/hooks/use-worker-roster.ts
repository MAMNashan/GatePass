import { useCallback, useEffect, useState } from 'react';
import { ensureDatabaseSeeded, profileRepository, SEED_PROFILES } from '../db';
import { AttendanceRosterEntry } from '../utils/attendance-summary';

const EMPTY_ROSTER: readonly AttendanceRosterEntry[] = [];

function toRoster(
  profiles: ReadonlyArray<AttendanceRosterEntry & { active?: boolean }>,
): AttendanceRosterEntry[] {
  return profiles
    .filter(profile => profile.active !== false)
    .map(({ workerId, name, siteId }) => ({ workerId, name, siteId }));
}

async function loadRoster(): Promise<AttendanceRosterEntry[]> {
  try {
    await ensureDatabaseSeeded();
    return toRoster(await profileRepository.listByRole('worker'));
  } catch {
    return toRoster(SEED_PROFILES.filter(item => item.role === 'worker'));
  }
}

/**
 * Active workers known to this device. Stays empty, and never reads other
 * workers' profiles, unless `enabled` (manager role).
 */
export function useWorkerRoster(enabled: boolean) {
  const [roster, setRoster] =
    useState<readonly AttendanceRosterEntry[]>(EMPTY_ROSTER);

  useEffect(() => {
    if (!enabled) {
      setRoster(EMPTY_ROSTER);
      return;
    }
    let cancelled = false;
    loadRoster()
      .then(next => {
        if (!cancelled) {
          setRoster(next);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  const reloadRoster = useCallback(async () => {
    if (enabled) {
      setRoster(await loadRoster());
    }
  }, [enabled]);

  return { roster: enabled ? roster : EMPTY_ROSTER, reloadRoster };
}
