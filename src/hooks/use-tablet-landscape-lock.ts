import { useEffect } from 'react';
import {
  getKioskOrientationAdapter,
  lockKioskLandscape,
  unlockKioskOrientation,
} from '../api/services/kiosk-orientation-service';
import { useTabletLayout } from './use-tablet-layout';

export interface TabletOrientationLockState {
  isLockedToLandscape: boolean;
  isNativeBacked: boolean;
}

/**
 * Locks screen orientation to landscape while mounted on tablet kiosk screens,
 * and unlocks all orientations cleanly on unmount.
 */
export function useTabletLandscapeLock(
  enabled: boolean = true,
): TabletOrientationLockState {
  const { isTablet } = useTabletLayout();
  const shouldLock = enabled && isTablet;

  useEffect(() => {
    if (!shouldLock) {
      return undefined;
    }

    lockKioskLandscape();
    return () => {
      unlockKioskOrientation();
    };
  }, [shouldLock]);

  return {
    isLockedToLandscape: shouldLock,
    isNativeBacked: getKioskOrientationAdapter().isNativeBacked,
  };
}
