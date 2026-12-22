import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking } from 'react-native';
import {
  Camera,
  useCameraDevice,
  useCameraPermission,
  useCodeScanner,
} from 'react-native-vision-camera';
import {
  parseEvacuationQrPayload,
  verifyEvacuationQrForManagerScan,
} from '../api/services/evacuation-qr-service';
import { APP_CONFIG } from '../constants/config';
import { createEvacuationQrPayload, findCachedProfileByWorkerId } from '../db';
import { useAlarmStore } from '../store/use-alarm-store';
import { useGateStore } from '../store/use-gate-store';
import { ScanFeedback } from '../types/gatepass';
import { createQrPassPayload, validateQrCode } from '../utils/qr-validator';

interface UseGateScannerOptions {
  isEvacuationActive?: boolean;
  activeAlarmId?: string;
}

export function useGateScanner(
  isActiveTab: boolean,
  options?: UseGateScannerOptions,
) {
  const isEvacuationActive = options?.isEvacuationActive ?? false;
  const activeAlarmId = options?.activeAlarmId;
  const { hasPermission, requestPermission } = useCameraPermission();
  const device = useCameraDevice('back');
  const [permissionDeniedOnce, setPermissionDeniedOnce] = useState(false);
  const [isScanLocked, setIsScanLocked] = useState(false);
  const [scanFeedback, setScanFeedback] = useState<ScanFeedback | null>(null);
  const scanLockRef = useRef(false);
  const unlockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastScanRef = useRef<{ value: string; at: number } | null>(null);
  const recordAccessScan = useGateStore(state => state.recordAccessScan);
  const isPassAlreadyUsed = useGateStore(state => state.isPassAlreadyUsed);
  const activityLog = useGateStore(state => state.activityLog);

  const systemPermissionStatus = hasPermission
    ? 'granted'
    : Camera.getCameraPermissionStatus();
  const isPermissionBlocked =
    !hasPermission &&
    (permissionDeniedOnce ||
      systemPermissionStatus === 'denied' ||
      systemPermissionStatus === 'restricted');
  const cameraReady = hasPermission && Boolean(device);

  const clearUnlockTimer = useCallback(() => {
    if (unlockTimerRef.current) {
      clearTimeout(unlockTimerRef.current);
      unlockTimerRef.current = null;
    }
  }, []);

  const unlockScanner = useCallback(() => {
    clearUnlockTimer();
    scanLockRef.current = false;
    setIsScanLocked(false);
  }, [clearUnlockTimer]);

  useEffect(() => {
    if (!isActiveTab) {
      unlockScanner();
    }
  }, [isActiveTab, unlockScanner]);

  useEffect(() => clearUnlockTimer, [clearUnlockTimer]);

  const handleRequestPermission = useCallback(async () => {
    const granted = await requestPermission();
    if (!granted) {
      setPermissionDeniedOnce(true);
    }
  }, [requestPermission]);

  const handleOpenSettings = useCallback(() => {
    return Linking.openSettings();
  }, []);

  const processScannedValue = useCallback(
    (rawValue: string) => {
      if (scanLockRef.current) {
        return;
      }

      const now = Date.now();
      const lastScan = lastScanRef.current;
      if (
        lastScan &&
        lastScan.value === rawValue &&
        now - lastScan.at < APP_CONFIG.QR_VALIDITY_MS
      ) {
        return;
      }

      lastScanRef.current = { value: rawValue, at: now };
      scanLockRef.current = true;
      setIsScanLocked(true);

      const scheduleUnlock = () => {
        clearUnlockTimer();
        unlockTimerRef.current = setTimeout(() => {
          unlockTimerRef.current = null;
          scanLockRef.current = false;
          setIsScanLocked(false);
        }, APP_CONFIG.SCAN_LOCK_DURATION_MS);
      };

      const evacuationPayload = parseEvacuationQrPayload(rawValue);
      if (evacuationPayload) {
        verifyEvacuationQrForManagerScan(rawValue, activeAlarmId, now)
          .then(result => {
            if (result.valid) {
              useAlarmStore.getState().receiveSafeReport(
                {
                  alarmId: result.alarmId,
                  workerId: result.workerId,
                  name: result.workerName,
                  timestamp: result.scannedAt,
                },
                result.scannedAt,
              );
              setScanFeedback({
                id: `evac-safe-${result.workerId}-${now}`,
                status: 'ALLOWED',
                workerId: result.workerId,
                workerName: result.workerName,
                siteId: result.siteId,
                headline: 'Marked Safe at Evacuation Point',
                scannedAt: now,
              });
            } else {
              setScanFeedback({
                id: `evac-denied-${now}`,
                status: 'DENIED',
                workerId: result.workerId ?? evacuationPayload.workerId,
                siteId: result.siteId ?? evacuationPayload.siteId,
                reason: result.message,
                scannedAt: now,
              });
            }
          })
          .catch(() => {
            setScanFeedback({
              id: `evac-denied-${now}`,
              status: 'DENIED',
              workerId: evacuationPayload.workerId,
              siteId: evacuationPayload.siteId,
              reason: 'Unable to verify evacuation QR against local database.',
              scannedAt: now,
            });
          })
          .finally(scheduleUnlock);
        return;
      }

      const validation = validateQrCode(
        rawValue,
        APP_CONFIG.CURRENT_SITE_ID,
        now,
      );

      if (validation.valid && isPassAlreadyUsed(validation.payload)) {
        setScanFeedback({
          id: `denied-${now}`,
          status: 'DENIED',
          workerId: validation.payload.workerId,
          siteId: validation.payload.siteId,
          reason: 'Pass already used. Wait for the QR to refresh.',
          scannedAt: now,
        });
      } else if (validation.valid) {
        const entry = recordAccessScan(validation.payload, now);
        setScanFeedback({
          id: entry.id,
          status: 'ALLOWED',
          workerId: entry.workerId,
          workerName:
            entry.workerName ??
            findCachedProfileByWorkerId(entry.workerId)?.name,
          siteId: entry.siteId,
          action: entry.action,
          scannedAt: now,
        });
      } else {
        setScanFeedback({
          id: `denied-${now}`,
          status: 'DENIED',
          workerId: validation.payload?.workerId,
          siteId: validation.payload?.siteId,
          reason: validation.message,
          scannedAt: now,
        });
      }

      scheduleUnlock();
    },
    [activeAlarmId, clearUnlockTimer, isPassAlreadyUsed, recordAccessScan],
  );

  const handleResetScanner = useCallback(() => {
    lastScanRef.current = null;
    unlockScanner();
  }, [unlockScanner]);

  const handleScanAgain = useCallback(() => {
    handleResetScanner();
    setScanFeedback(null);
  }, [handleResetScanner]);

  const simulateScan = useCallback(
    (rawValue: string) => {
      handleResetScanner();
      processScannedValue(rawValue);
    },
    [handleResetScanner, processScannedValue],
  );

  const simulateValidScan = useCallback(() => {
    simulateScan(
      JSON.stringify(createQrPassPayload('W001', APP_CONFIG.CURRENT_SITE_ID)),
    );
  }, [simulateScan]);

  const simulateExpiredScan = useCallback(() => {
    simulateScan(
      JSON.stringify(
        createQrPassPayload(
          'W001',
          APP_CONFIG.CURRENT_SITE_ID,
          Date.now() - 60_000,
          30_000,
        ),
      ),
    );
  }, [simulateScan]);

  const simulateWrongSiteScan = useCallback(() => {
    simulateScan(JSON.stringify(createQrPassPayload('W003', 'SITE-2')));
  }, [simulateScan]);

  const simulateInvalidScan = useCallback(() => {
    simulateScan('INVALID-QR-STRING');
  }, [simulateScan]);

  const simulateEvacuationQrScan = useCallback(() => {
    const profile = findCachedProfileByWorkerId('W001');
    const alarmId = activeAlarmId ?? 'EVAC-DEV';
    simulateScan(
      JSON.stringify(
        createEvacuationQrPayload({
          alarmId,
          workerId: profile?.workerId ?? 'W001',
          name: profile?.name ?? 'Alex Perera',
          email: profile?.email ?? 'alex@example.com',
          siteId: profile?.siteId ?? APP_CONFIG.CURRENT_SITE_ID,
          issuedAt: Date.now(),
        }),
      ),
    );
  }, [activeAlarmId, simulateScan]);

  const codeScanner = useCodeScanner({
    codeTypes: ['qr'],
    onCodeScanned: codes => {
      if (scanLockRef.current || codes.length === 0) {
        return;
      }
      const firstValue = codes[0]?.value;
      if (typeof firstValue === 'string' && firstValue.length > 0) {
        processScannedValue(firstValue);
      }
    },
  });

  return {
    hasPermission,
    device,
    isPermissionBlocked,
    isScanLocked,
    scanFeedback,
    cameraReady,
    recentEntries: activityLog.slice(0, 3),
    codeScanner,
    handleRequestPermission,
    handleOpenSettings,
    handleScanAgain,
    simulateValidScan,
    simulateExpiredScan,
    simulateWrongSiteScan,
    simulateInvalidScan,
    simulateEvacuationQrScan,
    isEvacuationActive,
  };
}
