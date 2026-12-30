import { NativeModules } from 'react-native';

export type KioskOrientationMode = 'landscape' | 'unlocked';

export interface KioskOrientationAdapter {
  readonly isNativeBacked: boolean;
  lockLandscape: () => void;
  unlockAllOrientations: () => void;
}

interface NativeOrientationModule {
  lockToLandscape?: () => void;
  unlockAllOrientations?: () => void;
}

function getNativeOrientationModule(): NativeOrientationModule | null {
  const nativeModules = NativeModules as Record<string, unknown>;
  const candidate = nativeModules.Orientation;
  if (typeof candidate === 'object' && candidate !== null) {
    return candidate as NativeOrientationModule;
  }
  return null;
}

const defaultAdapter: KioskOrientationAdapter = {
  get isNativeBacked(): boolean {
    const mod = getNativeOrientationModule();
    return Boolean(mod?.lockToLandscape && mod?.unlockAllOrientations);
  },
  lockLandscape: () => {
    const mod = getNativeOrientationModule();
    if (typeof mod?.lockToLandscape === 'function') {
      mod.lockToLandscape();
    }
  },
  unlockAllOrientations: () => {
    const mod = getNativeOrientationModule();
    if (typeof mod?.unlockAllOrientations === 'function') {
      mod.unlockAllOrientations();
    }
  },
};

let activeAdapter: KioskOrientationAdapter = defaultAdapter;

/**
 * Registers a custom orientation adapter (e.g. `react-native-orientation-locker`
 * or `expo-screen-orientation` once linked natively, or a mock in tests).
 */
export function registerKioskOrientationAdapter(
  adapter: KioskOrientationAdapter | null,
): void {
  activeAdapter = adapter ?? defaultAdapter;
}

export function getKioskOrientationAdapter(): KioskOrientationAdapter {
  return activeAdapter;
}

export function lockKioskLandscape(): void {
  activeAdapter.lockLandscape();
}

export function unlockKioskOrientation(): void {
  activeAdapter.unlockAllOrientations();
}
