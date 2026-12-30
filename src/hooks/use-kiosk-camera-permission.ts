import { useCallback, useEffect, useState } from 'react';
import { Linking } from 'react-native';
import { Camera } from 'react-native-vision-camera';
import { KioskCameraPermissionState } from '../types/visitor';

export interface KioskCameraPermissionResult {
  status: KioskCameraPermissionState;
  isAvailable: boolean;
  requestPermission: () => Promise<boolean>;
  openSettings: () => Promise<void>;
}

function readCameraPermissionStatus(): KioskCameraPermissionState {
  try {
    if (typeof Camera?.getCameraPermissionStatus !== 'function') {
      return 'unavailable';
    }
    const raw = Camera.getCameraPermissionStatus();
    if (raw === 'granted') {
      return 'granted';
    }
    if (raw === 'not-determined') {
      return 'not-determined';
    }
    if (raw === 'denied' || raw === 'restricted') {
      return 'denied';
    }
    return 'unavailable';
  } catch {
    return 'unavailable';
  }
}

/**
 * Lightweight camera permission check for kiosk QR scanning with graceful
 * fallback to manual ID entry when camera access is denied or unavailable.
 */
export function useKioskCameraPermission(): KioskCameraPermissionResult {
  const [status, setStatus] = useState<KioskCameraPermissionState>(() =>
    readCameraPermissionStatus(),
  );

  useEffect(() => {
    setStatus(readCameraPermissionStatus());
  }, []);

  const requestPermission = useCallback(async (): Promise<boolean> => {
    try {
      if (typeof Camera?.requestCameraPermission !== 'function') {
        setStatus('unavailable');
        return false;
      }
      const next = await Camera.requestCameraPermission();
      const granted = next === 'granted';
      setStatus(granted ? 'granted' : 'denied');
      return granted;
    } catch {
      setStatus('unavailable');
      return false;
    }
  }, []);

  const openSettings = useCallback(async (): Promise<void> => {
    try {
      await Linking.openSettings();
    } catch {
      // Safe no-op in simulator/test environments.
    }
  }, []);

  return {
    status,
    isAvailable: status === 'granted',
    requestPermission,
    openSettings,
  };
}
