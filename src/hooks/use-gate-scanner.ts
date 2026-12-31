import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking } from 'react-native';
import {
  Camera,
  useCameraDevice,
  useCameraPermission,
  useCodeScanner,
} from 'react-native-vision-camera';
import { dispatchAttendanceNotification } from '../api/services/attendance-notification-dispatch';
import { shareAttendanceEntry } from '../api/services/attendance-sync-service';
import {
  issueWorkerEvacuationQrToken,
  lookupAndVerifyEvacuationQr,
  parseEvacuationQrPayload,
  verifyEvacuationQrForManagerScan,
} from '../api/services/evacuation-qr-service';
import { shareSafeConfirmation } from '../api/services/safe-confirmation-service';
import { APP_CONFIG } from '../constants/config';
import { findCachedProfileByWorkerId } from '../db';
import { useAlarmStore } from '../store/use-alarm-store';
import { useGateStore } from '../store/use-gate-store';
import { MarkSafeMethod } from '../types/evacuation';
import {
  AttendanceAction,
  QrPassPayload,
  ScanFeedback,
} from '../types/gatepass';
import { createQrPassPayload, validateQrCode } from '../utils/qr-validator';

interface SafeWorker {
  /** Missing if the alarm could not be sent, so only this phone knows. */
  alarmId?: string;
  workerId: string;
  workerName: string;
  siteId: string;
}

interface SafeMarking extends SafeWorker {
  method: MarkSafeMethod;
}

interface SafeRejection {
  alarmId?: string;
  workerId: string;
  siteId: string;
  reason: string;
  message: string;
}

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
  const unlockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Codes already handled, by when they were read. */
  const recentValuesRef = useRef(new Map<string, number>());
  /** Workers just accepted, by when their pass was last in view. */
  const acceptedWorkersRef = useRef(new Map<string, number>());
  /** Workers whose manual marking is still being saved. */
  const markingSafeRef = useRef(new Set<string>());
  const scanSequenceRef = useRef(0);
  const shownSequenceRef = useRef(0);
  const recordAccessScan = useGateStore(state => state.recordAccessScan);
  const isPassAlreadyUsed = useGateStore(state => state.isPassAlreadyUsed);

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

  /** Shows a result unless a newer scan has already shown its own. */
  const showFeedback = useCallback((sequence: number, next: ScanFeedback) => {
    if (sequence >= shownSequenceRef.current) {
      shownSequenceRef.current = sequence;
      setScanFeedback(next);
    }
  }, []);

  const beginScan = useCallback(() => {
    scanSequenceRef.current += 1;
    clearUnlockTimer();
    setIsScanLocked(true);
    unlockTimerRef.current = setTimeout(() => {
      unlockTimerRef.current = null;
      setIsScanLocked(false);
    }, APP_CONFIG.SCAN_LOCK_DURATION_MS);
    return scanSequenceRef.current;
  }, [clearUnlockTimer]);

  const showDenied = useCallback(
    (
      sequence: number,
      now: number,
      reason: string,
      payload?: Partial<QrPassPayload>,
    ) => {
      showFeedback(sequence, {
        id: `denied-${sequence}`,
        status: 'DENIED',
        workerId: payload?.workerId,
        workerName: payload?.workerId
          ? findCachedProfileByWorkerId(payload.workerId)?.name
          : undefined,
        siteId: payload?.siteId,
        reason,
        scannedAt: now,
      });
    },
    [showFeedback],
  );

  /** Shared by QR and manual checks: record, sync to other phones, show. */
  const acceptPass = useCallback(
    (sequence: number, payload: QrPassPayload, now: number) => {
      const entry = recordAccessScan(payload, now);
      acceptedWorkersRef.current.set(payload.workerId, now);
      shareAttendanceEntry(entry).catch(() => undefined);
      dispatchAttendanceNotification({
        entryId: entry.id,
        workerId: entry.workerId,
        workerName: entry.workerName,
        action: entry.action,
        siteId: entry.siteId,
        timestamp: entry.timestamp,
      });
      showFeedback(sequence, {
        id: entry.id,
        status: 'ALLOWED',
        workerId: entry.workerId,
        workerName: entry.workerName,
        siteId: entry.siteId,
        action: entry.action,
        scannedAt: now,
      });
    },
    [recordAccessScan, showFeedback],
  );

  /** Shared by QR and manual marking: record, tell other phones, show. */
  const acceptSafe = useCallback(
    (
      sequence: number,
      { alarmId, workerId, workerName, siteId, method }: SafeMarking,
      now: number,
    ) => {
      useAlarmStore
        .getState()
        .receiveSafeReport(
          { alarmId, workerId, name: workerName, timestamp: now, method },
          now,
        );
      if (alarmId) {
        shareSafeConfirmation({ alarmId, workerId, time: now, method }).catch(
          () => undefined,
        );
      }
      showFeedback(sequence, {
        id: `evac-safe-${sequence}`,
        status: 'ALLOWED',
        workerId,
        workerName,
        siteId,
        headline: 'Checked in at the assembly point',
        scannedAt: now,
      });
    },
    [showFeedback],
  );

  const denySafe = useCallback(
    (
      sequence: number,
      now: number,
      { alarmId, workerId, siteId, reason, message }: SafeRejection,
    ) => {
      if (reason === 'ALREADY_CONSUMED' && alarmId) {
        // Their phone may have missed the first confirmation.
        const marked = useAlarmStore
          .getState()
          .markedSafeWorkers.find(entry => entry.workerId === workerId);
        shareSafeConfirmation({
          alarmId,
          workerId,
          time: marked?.time ?? now,
          method: marked?.method,
        }).catch(() => undefined);
      }
      showDenied(sequence, now, message, { workerId, siteId });
    },
    [showDenied],
  );

  const processScannedValue = useCallback(
    (rawValue: string) => {
      const now = Date.now();
      const evacuationPayload = parseEvacuationQrPayload(rawValue);
      const validation = evacuationPayload
        ? null
        : validateQrCode(rawValue, APP_CONFIG.CURRENT_SITE_ID, now);

      // A pass refreshes every 30 s. While an accepted worker's phone stays in
      // view, its next pass must not check them straight back out.
      const passWorkerId = validation?.payload?.workerId;
      const acceptedAt = passWorkerId
        ? acceptedWorkersRef.current.get(passWorkerId)
        : undefined;
      if (
        passWorkerId &&
        acceptedAt !== undefined &&
        now - acceptedAt < APP_CONFIG.SCAN_LOCK_DURATION_MS
      ) {
        acceptedWorkersRef.current.set(passWorkerId, now);
        return;
      }

      // Codes already handled stay ignored, even with several in view.
      for (const [value, readAt] of recentValuesRef.current) {
        if (now - readAt >= APP_CONFIG.QR_VALIDITY_MS) {
          recentValuesRef.current.delete(value);
        }
      }
      if (recentValuesRef.current.has(rawValue)) {
        return;
      }
      recentValuesRef.current.set(rawValue, now);
      const sequence = beginScan();

      if (evacuationPayload) {
        verifyEvacuationQrForManagerScan(rawValue, activeAlarmId, now)
          .then(result => {
            if (result.valid) {
              acceptSafe(sequence, { ...result, method: 'qr_scan' }, now);
            } else {
              denySafe(sequence, now, {
                alarmId: evacuationPayload.alarmId,
                workerId: result.workerId ?? evacuationPayload.workerId,
                siteId: result.siteId ?? evacuationPayload.siteId,
                reason: result.reason,
                message: result.message,
              });
            }
          })
          .catch(() => {
            showDenied(
              sequence,
              now,
              'Unable to verify evacuation QR against local database.',
              evacuationPayload,
            );
          });
        return;
      }

      if (!validation?.valid) {
        showDenied(
          sequence,
          now,
          validation?.message ?? 'Invalid QR format.',
          validation?.payload,
        );
      } else if (isPassAlreadyUsed(validation.payload)) {
        showDenied(
          sequence,
          now,
          'Pass already used. Wait for the QR to refresh.',
          validation.payload,
        );
      } else {
        acceptPass(sequence, validation.payload, now);
      }
    },
    [
      acceptPass,
      acceptSafe,
      activeAlarmId,
      beginScan,
      denySafe,
      isPassAlreadyUsed,
      showDenied,
    ],
  );

  /** Checks someone in or out without a pass, under the same site rule. */
  const submitManualCheck = useCallback(
    (
      { workerId, siteId }: { workerId: string; siteId: string },
      action: AttendanceAction,
    ) => {
      const now = Date.now();
      const sequence = beginScan();
      const payload = createQrPassPayload(workerId, siteId, now);
      const validation = validateQrCode(
        JSON.stringify(payload),
        APP_CONFIG.CURRENT_SITE_ID,
        now,
      );
      const isCheckedIn =
        useGateStore.getState().getWorkerStatus(workerId) === 'CHECKED_IN';

      if (!validation.valid) {
        showDenied(sequence, now, validation.message, payload);
      } else if (isCheckedIn !== (action === 'CHECK_OUT')) {
        // Another phone got there first; recording would do the opposite.
        showDenied(
          sequence,
          now,
          isCheckedIn ? 'Already checked in.' : 'Already checked out.',
          payload,
        );
      } else {
        acceptPass(sequence, validation.payload, now);
      }
    },
    [acceptPass, beginScan, showDenied],
  );

  /**
   * Marks someone safe without their pass, once confirmed. Uses up the same one-time token as
   * their QR, so scanning it later reports them as already safe.
   */
  const submitManualSafe = useCallback(
    async ({ workerId, workerName, siteId }: SafeWorker) => {
      // A double tap must not replace MARKED SAFE with "already safe".
      if (markingSafeRef.current.has(workerId)) {
        return;
      }
      markingSafeRef.current.add(workerId);
      const now = Date.now();
      const sequence = beginScan();
      const worker: SafeWorker = {
        alarmId: activeAlarmId,
        workerId,
        workerName,
        siteId: siteId || APP_CONFIG.CURRENT_SITE_ID,
      };
      const deny = (reason: string, message: string) =>
        denySafe(sequence, now, { ...worker, reason, message });

      try {
        const siteCheck = validateQrCode(
          JSON.stringify(createQrPassPayload(workerId, worker.siteId, now)),
          APP_CONFIG.CURRENT_SITE_ID,
          now,
        );
        if (!siteCheck.valid) {
          deny(siteCheck.reason, siteCheck.message);
          return;
        }
        const isAlreadySafe = useAlarmStore
          .getState()
          .markedSafeWorkers.some(entry => entry.workerId === workerId);
        if (isAlreadySafe) {
          deny('ALREADY_CONSUMED', 'Already marked safe.');
          return;
        }
        if (activeAlarmId) {
          const token = await issueWorkerEvacuationQrToken({
            alarmId: activeAlarmId,
            workerId,
            name: workerName,
            siteId: worker.siteId,
          });
          const result = await lookupAndVerifyEvacuationQr(
            token.payloadJson,
            activeAlarmId,
            now,
          );
          if (!result.valid) {
            deny(result.reason, result.message);
            return;
          }
        }
        acceptSafe(sequence, { ...worker, method: 'manual_confirmed' }, now);
      } catch {
        deny('FAILED', 'Could not mark safe. Try again.');
      } finally {
        markingSafeRef.current.delete(workerId);
      }
    },
    [acceptSafe, activeAlarmId, beginScan, denySafe],
  );

  const dismissFeedback = useCallback(() => setScanFeedback(null), []);

  // Every new result restarts the countdown.
  useEffect(() => {
    if (!scanFeedback) {
      return;
    }
    const timer = setTimeout(
      dismissFeedback,
      APP_CONFIG.SCAN_RESULT_VISIBLE_MS,
    );
    return () => clearTimeout(timer);
  }, [dismissFeedback, scanFeedback]);

  const handleResetScanner = useCallback(() => {
    recentValuesRef.current.clear();
    acceptedWorkersRef.current.clear();
    unlockScanner();
  }, [unlockScanner]);

  const handleScanAgain = useCallback(() => {
    handleResetScanner();
    dismissFeedback();
  }, [dismissFeedback, handleResetScanner]);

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
    const alarmId = activeAlarmId ?? 'EVAC-DEV';
    issueWorkerEvacuationQrToken({
      alarmId,
      workerId: 'W001',
      siteId: APP_CONFIG.CURRENT_SITE_ID,
    })
      .then(token => {
        simulateScan(token.payloadJson);
      })
      .catch(() => undefined);
  }, [activeAlarmId, simulateScan]);

  const codeScanner = useCodeScanner({
    codeTypes: ['qr'],
    onCodeScanned: codes => {
      // Handled codes are skipped, so one left in view cannot hide another.
      for (const { value } of codes) {
        if (value) {
          processScannedValue(value);
        }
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
    codeScanner,
    handleRequestPermission,
    handleOpenSettings,
    handleScanAgain,
    dismissFeedback,
    submitManualCheck,
    submitManualSafe,
    simulateValidScan,
    simulateExpiredScan,
    simulateWrongSiteScan,
    simulateInvalidScan,
    simulateEvacuationQrScan,
    isEvacuationActive,
  };
}
