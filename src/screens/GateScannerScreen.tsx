import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  Camera,
  useCameraDevice,
  useCameraPermission,
  useCodeScanner,
} from 'react-native-vision-camera';
import { CustomButton } from '../components/CustomButton';
import { CustomCard } from '../components/CustomCard';
import { StatusBadge } from '../components/StatusBadge';
import { APP_CONFIG, SAMPLE_EMPLOYEE_DIRECTORY } from '../constants/config';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { useGateStore } from '../stores/useGateStore';
import { ScanFeedback } from '../types/gatepass';
import { formatTime } from '../utils/dateFormatter';
import { createQrPassPayload, validateQrCode } from '../utils/qrValidator';

interface GateScannerScreenProps {
  isActiveTab: boolean;
  onOpenActivityLog: () => void;
}

export function GateScannerScreen({
  isActiveTab,
  onOpenActivityLog,
}: GateScannerScreenProps) {
  const { hasPermission, requestPermission } = useCameraPermission();
  const device = useCameraDevice('back');

  const [permissionDeniedOnce, setPermissionDeniedOnce] = useState(false);
  const [isScanLocked, setIsScanLocked] = useState(false);
  const [scanFeedback, setScanFeedback] = useState<ScanFeedback | null>(null);
  const scanLockRef = useRef(false);
  const unlockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The last code we processed. While a worker keeps their phone in front of
  // the camera, the same code is read many times per second: ignore repeats.
  const lastScanRef = useRef<{ value: string; at: number } | null>(null);

  const recordAccessScan = useGateStore(state => state.recordAccessScan);
  const isPassAlreadyUsed = useGateStore(state => state.isPassAlreadyUsed);
  const activityLog = useGateStore(state => state.activityLog);

  // iOS only shows the permission prompt once. After "Don't Allow" the user
  // must go to Settings, so detect that state up front.
  const systemPermissionStatus = hasPermission
    ? 'granted'
    : Camera.getCameraPermissionStatus();
  const isPermissionBlocked =
    !hasPermission &&
    (permissionDeniedOnce ||
      systemPermissionStatus === 'denied' ||
      systemPermissionStatus === 'restricted');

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
            SAMPLE_EMPLOYEE_DIRECTORY[entry.workerId]?.name,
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

      // Resume scanning automatically; the result card stays visible.
      clearUnlockTimer();
      unlockTimerRef.current = setTimeout(() => {
        unlockTimerRef.current = null;
        scanLockRef.current = false;
        setIsScanLocked(false);
      }, APP_CONFIG.SCAN_LOCK_DURATION_MS);
    },
    [clearUnlockTimer, isPassAlreadyUsed, recordAccessScan],
  );

  /** Manual "scan next": also allows re-reading the same code on purpose. */
  const handleResetScanner = useCallback(() => {
    lastScanRef.current = null;
    unlockScanner();
  }, [unlockScanner]);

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

  const latestEntries = activityLog.slice(0, 3);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Gate Scanner</Text>
          <Text style={styles.subtitle}>
            Active Gate: {APP_CONFIG.CURRENT_SITE_ID}
          </Text>
        </View>
        <StatusBadge
          label={hasPermission ? 'Camera Ready' : 'Permission Needed'}
          tone={hasPermission ? 'success' : 'warning'}
        />
      </View>

      {/* Camera / Permission Card */}
      <CustomCard style={styles.cameraCard}>
        {!hasPermission ? (
          <View style={styles.permissionBox}>
            <StatusBadge label="Camera Permission Required" tone="warning" />
            <Text style={styles.permissionTitle}>
              Allow Camera Access to Scan Passes
            </Text>
            <Text style={styles.permissionText}>
              GatePass uses your iPhone camera solely to read employee QR codes
              at the gate. No photos or videos are saved.
            </Text>

            <CustomButton
              title={
                isPermissionBlocked
                  ? 'Request Permission Again'
                  : 'Enable Camera Access'
              }
              onPress={handleRequestPermission}
            />

            {isPermissionBlocked ? (
              <CustomButton
                title="Open iPhone Settings"
                variant="outline"
                onPress={() => Linking.openSettings()}
              />
            ) : null}
          </View>
        ) : !device ? (
          <View style={styles.permissionBox}>
            <StatusBadge label="Camera Unavailable" tone="danger" />
            <Text style={styles.permissionTitle}>No Back Camera Found</Text>
            <Text style={styles.permissionText}>
              Live QR scanning requires a physical iPhone camera. Simulators do
              not provide a hardware camera feed.
            </Text>
          </View>
        ) : (
          <View style={styles.cameraWrapper}>
            <Camera
              style={styles.camera}
              device={device}
              isActive={isActiveTab && hasPermission}
              codeScanner={codeScanner}
            />
            <View pointerEvents="none" style={styles.reticleOverlay}>
              <View style={styles.reticleBox} />
              <Text style={styles.reticleHint}>
                {isScanLocked
                  ? 'Scanner paused — review result below'
                  : 'Align employee QR pass inside the frame'}
              </Text>
            </View>
          </View>
        )}
      </CustomCard>

      {/* Access Result Banner */}
      {scanFeedback ? (
        <CustomCard
          style={[
            styles.resultCard,
            scanFeedback.status === 'ALLOWED'
              ? styles.allowedCard
              : styles.deniedCard,
          ]}>
          <View style={styles.resultHeader}>
            <StatusBadge
              label={
                scanFeedback.status === 'ALLOWED'
                  ? '✓ ALLOWED'
                  : '✕ DENIED'
              }
              tone={scanFeedback.status === 'ALLOWED' ? 'success' : 'danger'}
            />
            <Text style={styles.resultTime}>
              {formatTime(scanFeedback.scannedAt)}
            </Text>
          </View>

          {scanFeedback.status === 'ALLOWED' ? (
            <View style={styles.resultBody}>
              <Text style={styles.allowedHeadline}>
                {scanFeedback.action === 'CHECK_IN'
                  ? 'Employee Checked In'
                  : 'Employee Checked Out'}
              </Text>
              <Text style={styles.resultDetail}>
                Worker: {scanFeedback.workerId}
                {scanFeedback.workerName ? ` · ${scanFeedback.workerName}` : ''}
              </Text>
              <Text style={styles.resultDetail}>
                Site: {scanFeedback.siteId}
              </Text>
            </View>
          ) : (
            <View style={styles.resultBody}>
              <Text style={styles.deniedHeadline}>Access Denied</Text>
              <Text style={styles.deniedReason}>{scanFeedback.reason}</Text>
              {scanFeedback.workerId ? (
                <Text style={styles.resultDetail}>
                  Worker: {scanFeedback.workerId}
                </Text>
              ) : null}
            </View>
          )}

          {isScanLocked ? (
            <CustomButton
              title="Scan Next Pass"
              variant="secondary"
              onPress={handleResetScanner}
            />
          ) : null}
        </CustomCard>
      ) : null}

      {/* Dev-only Validation Simulator for rapid testing */}
      {__DEV__ ? (
        <CustomCard style={styles.devCard}>
          <Text style={styles.devTitle}>Dev Practice Triggers</Text>
          <Text style={styles.devSubtitle}>
            Simulate scanning edge cases without printing separate QR codes:
          </Text>
          <View style={styles.devGrid}>
            <CustomButton
              title="Valid W001"
              variant="outline"
              onPress={() => {
                handleResetScanner();
                processScannedValue(
                  JSON.stringify(
                    createQrPassPayload('W001', APP_CONFIG.CURRENT_SITE_ID),
                  ),
                );
              }}
              style={styles.devBtn}
            />
            <CustomButton
              title="Expired QR"
              variant="outline"
              onPress={() => {
                handleResetScanner();
                const past = Date.now() - 60_000;
                processScannedValue(
                  JSON.stringify(
                    createQrPassPayload(
                      'W001',
                      APP_CONFIG.CURRENT_SITE_ID,
                      past,
                      30_000,
                    ),
                  ),
                );
              }}
              style={styles.devBtn}
            />
            <CustomButton
              title="Wrong Site"
              variant="outline"
              onPress={() => {
                handleResetScanner();
                processScannedValue(
                  JSON.stringify(createQrPassPayload('W003', 'SITE-2')),
                );
              }}
              style={styles.devBtn}
            />
            <CustomButton
              title="Bad Format"
              variant="outline"
              onPress={() => {
                handleResetScanner();
                processScannedValue('INVALID-QR-STRING');
              }}
              style={styles.devBtn}
            />
          </View>
        </CustomCard>
      ) : null}

      {/* Recent Scans Preview */}
      <CustomCard style={styles.historyCard}>
        <View style={styles.historyHeader}>
          <Text style={styles.historyTitle}>Recent Gate Activity</Text>
          <CustomButton
            title="View Full Log"
            variant="outline"
            onPress={onOpenActivityLog}
            style={styles.smallBtn}
          />
        </View>

        {latestEntries.length === 0 ? (
          <Text style={styles.emptyText}>
            No scans recorded yet. Successful scans will alternate CHECK IN and
            CHECK OUT.
          </Text>
        ) : (
          latestEntries.map(entry => (
            <View key={entry.id} style={styles.logRow}>
              <View>
                <Text style={styles.logWorker}>
                  {entry.workerId}
                  {entry.workerName ? ` · ${entry.workerName}` : ''}
                </Text>
                <Text style={styles.logMeta}>
                  {entry.siteId} · {formatTime(entry.timestamp)}
                </Text>
              </View>
              <StatusBadge
                label={entry.action === 'CHECK_IN' ? 'CHECK IN' : 'CHECK OUT'}
                tone={entry.action === 'CHECK_IN' ? 'success' : 'info'}
              />
            </View>
          ))
        )}
      </CustomCard>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    padding: SPACING.lg,
    gap: SPACING.lg,
    paddingBottom: SPACING.xl,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  title: {
    ...TYPOGRAPHY.title,
  },
  subtitle: {
    ...TYPOGRAPHY.caption,
    marginTop: 2,
  },
  cameraCard: {
    padding: SPACING.sm,
    overflow: 'hidden',
  },
  cameraWrapper: {
    height: 300,
    borderRadius: RADIUS.md,
    overflow: 'hidden',
    backgroundColor: COLORS.navy,
  },
  camera: {
    flex: 1,
  },
  reticleOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.md,
    backgroundColor: 'rgba(15, 23, 42, 0.2)',
  },
  reticleBox: {
    width: 190,
    height: 190,
    borderRadius: RADIUS.lg,
    borderWidth: 3,
    borderColor: COLORS.white,
    backgroundColor: 'transparent',
  },
  reticleHint: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: '700',
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 2,
    borderRadius: RADIUS.full,
    overflow: 'hidden',
  },
  permissionBox: {
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  permissionTitle: {
    ...TYPOGRAPHY.heading,
  },
  permissionText: {
    ...TYPOGRAPHY.body,
    lineHeight: 20,
  },
  resultCard: {
    gap: SPACING.md,
    borderWidth: 1.5,
  },
  allowedCard: {
    backgroundColor: COLORS.successLight,
    borderColor: COLORS.successBorder,
  },
  deniedCard: {
    backgroundColor: COLORS.dangerLight,
    borderColor: COLORS.dangerBorder,
  },
  resultHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  resultTime: {
    ...TYPOGRAPHY.mono,
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  resultBody: {
    gap: 4,
  },
  allowedHeadline: {
    ...TYPOGRAPHY.heading,
    color: COLORS.success,
  },
  deniedHeadline: {
    ...TYPOGRAPHY.heading,
    color: COLORS.dangerDark,
  },
  deniedReason: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.dangerDark,
  },
  resultDetail: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  devCard: {
    gap: SPACING.sm,
  },
  devTitle: {
    ...TYPOGRAPHY.subheading,
  },
  devSubtitle: {
    ...TYPOGRAPHY.caption,
  },
  devGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
  devBtn: {
    flexGrow: 1,
    minWidth: '45%',
  },
  historyCard: {
    gap: SPACING.md,
  },
  historyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  historyTitle: {
    ...TYPOGRAPHY.subheading,
  },
  smallBtn: {
    minHeight: 36,
    paddingVertical: SPACING.xs,
    paddingHorizontal: SPACING.md,
  },
  emptyText: {
    ...TYPOGRAPHY.body,
    lineHeight: 20,
  },
  logRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    gap: SPACING.sm,
  },
  logWorker: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  logMeta: {
    ...TYPOGRAPHY.caption,
    marginTop: 2,
  },
});
