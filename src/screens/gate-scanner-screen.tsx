import React, { useCallback, useEffect, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Camera } from 'react-native-vision-camera';
import { ActivityDetailSheet } from '../components/activity-detail-sheet';
import { AppButton } from '../components/app-button';
import { ConfirmSheet } from '../components/confirm-sheet';
import { CustomCard } from '../components/custom-card';
import { EvacuationEndedCard } from '../components/evacuation-ended-card';
import { EvacuationHeadcountCard } from '../components/evacuation-headcount-card';
import { Icon } from '../components/icon';
import { ManualCheckInSheet } from '../components/manual-check-in-sheet';
import { ManualMarkSafeSheet } from '../components/manual-mark-safe-sheet';
import { MarkedSafeList } from '../components/marked-safe-list';
import { PracticeTriggersCard } from '../components/practice-triggers-card';
import { SafeWorkerSheet } from '../components/safe-worker-sheet';
import { ScanReticle } from '../components/scan-reticle';
import { ScanResultPopup } from '../components/scan-result-popup';
import { ScreenHeader } from '../components/screen-header';
import { ScannerActivityCard } from '../components/scanner-activity-card';
import { StatusBadge } from '../components/status-badge';
import { APP_CONFIG } from '../constants/config';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { useGateScanner } from '../hooks/use-gate-scanner';
import { useNow } from '../hooks/use-now';
import { useSelection } from '../hooks/use-selection';
import { useSiteAttendance } from '../hooks/use-site-attendance';
import { useAlarmStore } from '../store/use-alarm-store';
import { useGateStore } from '../store/use-gate-store';
import { ActivityLogEntry } from '../types/gatepass';
import { WorkerAttendanceSummary } from '../utils/attendance-summary';
import { getEvacuationHeadcount } from '../utils/evacuation-headcount';

/** Refreshes the durations in the worker sheet. */
const ATTENDANCE_TICK_MS = 15_000;

interface GateScannerScreenProps {
  isActiveTab: boolean;
  onOpenActivityLog: () => void;
  onOpenSiteLeadMode?: () => void;
  isEvacuationActive?: boolean;
  onEndEvacuation?: () => Promise<void> | void;
}

export function GateScannerScreen({
  isActiveTab,
  onOpenActivityLog,
  onOpenSiteLeadMode,
  isEvacuationActive = false,
  onEndEvacuation,
}: GateScannerScreenProps) {
  const { width } = useWindowDimensions();
  const viewfinderHeight = Math.min(Math.max(width - 32, 280), 380);
  const [isEndSheetOpen, setIsEndSheetOpen] = useState(false);
  const [isEndingEvacuation, setIsEndingEvacuation] = useState(false);
  const activeAlarm = useAlarmStore(state => state.activeAlarm);
  const markedSafeWorkers = useAlarmStore(state => state.markedSafeWorkers);
  const {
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
  } = useGateScanner(isActiveTab, {
    isEvacuationActive,
    activeAlarmId: activeAlarm?.alarmId,
  });
  const {
    selected: selectedWorkerId,
    select: selectWorker,
    clear: clearWorker,
  } = useSelection<string>();
  const {
    selected: selectedEntry,
    select: selectEntry,
    clear: clearEntry,
  } = useSelection<ActivityLogEntry>();
  const closeDetails = useCallback(() => {
    clearEntry();
    clearWorker();
  }, [clearEntry, clearWorker]);
  const [isManualSheetOpen, setIsManualSheetOpen] = useState(false);
  const openManualSheet = useCallback(() => {
    dismissFeedback();
    setIsManualSheetOpen(true);
  }, [dismissFeedback]);
  // Marking someone safe stops their alarm, so it always needs a confirmation.
  const {
    selected: candidateId,
    select: selectCandidate,
    clear: clearCandidate,
  } = useSelection<string>();
  const {
    selected: safeWorkerId,
    select: selectSafeWorker,
    clear: clearSafeWorker,
  } = useSelection<string>();
  const closeManualSheet = useCallback(() => {
    setIsManualSheetOpen(false);
    clearCandidate();
  }, [clearCandidate]);
  // Each mode has its own sheet, so never carry one over into the other.
  useEffect(closeManualSheet, [closeManualSheet, isEvacuationActive]);
  const handleSelectCandidate = useCallback(
    ({ workerId }: WorkerAttendanceSummary) => {
      dismissFeedback();
      selectCandidate(workerId);
    },
    [dismissFeedback, selectCandidate],
  );
  const handleConfirmSafe = useCallback(
    ({ workerId, workerName, siteId }: WorkerAttendanceSummary) => {
      closeManualSheet();
      submitManualSafe({ workerId, workerName, siteId }).catch(() => undefined);
    },
    [closeManualSheet, submitManualSafe],
  );

  // A scan can land between ticks, so never let "now" trail the newest entry.
  const activityLog = useGateStore(state => state.activityLog);
  const now = Math.max(
    useNow(ATTENDANCE_TICK_MS),
    activityLog[0]?.timestamp ?? 0,
  );
  const { knownWorkers } = useSiteAttendance(true, now);
  const onSiteWorkers = knownWorkers.filter(
    worker => worker.currentStatus === 'on_site',
  );
  const selectedWorker =
    knownWorkers.find(worker => worker.workerId === selectedWorkerId) ?? null;
  const candidate =
    knownWorkers.find(worker => worker.workerId === candidateId) ?? null;
  const safeEntry =
    markedSafeWorkers.find(entry => entry.workerId === safeWorkerId) ?? null;

  const handleConfirmEndEvacuation = useCallback(async () => {
    if (isEndingEvacuation) {
      return;
    }
    setIsEndingEvacuation(true);
    try {
      await onEndEvacuation?.();
    } finally {
      setIsEndingEvacuation(false);
      setIsEndSheetOpen(false);
    }
  }, [isEndingEvacuation, onEndEvacuation]);

  return (
    <View style={styles.flex}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <ScreenHeader
          title={isEvacuationActive ? 'Evacuation Scanner' : 'Gate Scanner'}
          subtitle={
            isEvacuationActive
              ? `Active evacuation · ${APP_CONFIG.CURRENT_SITE_ID}`
              : `Checkpoint · ${APP_CONFIG.CURRENT_SITE_ID}`
          }
          right={
            isEvacuationActive ? (
              <StatusBadge label="Evacuation active" tone="danger" />
            ) : (
              <StatusBadge
                label={cameraReady ? 'Camera ready' : 'Camera off'}
                tone={cameraReady ? 'success' : 'warning'}
              />
            )
          }
        />

        {isEvacuationActive ? (
          <CustomCard
            style={styles.evacuationCard}
            testID="evacuation-active-banner"
          >
            <View style={styles.evacuationTop}>
              <View style={styles.evacuationIcon}>
                <Icon name="siren" size={22} color={COLORS.danger} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.evacuationTitle}>
                  Evacuation in progress
                </Text>
                <Text style={styles.evacuationSubtitle}>
                  {activeAlarm
                    ? `Alarm ${activeAlarm.alarmId} · Navigation is locked until the evacuation ends.`
                    : 'Navigation is locked until the evacuation ends.'}
                </Text>
              </View>
            </View>
            <AppButton
              label="End Evacuation"
              icon="shield"
              variant="danger"
              size="md"
              onPress={() => setIsEndSheetOpen(true)}
            />
          </CustomCard>
        ) : (
          <EvacuationEndedCard />
        )}

        {/* Viewfinder / permission panel */}
        <View style={[styles.viewfinder, { height: viewfinderHeight }]}>
          {!hasPermission ? (
            <View style={styles.panel}>
              <View style={styles.panelIcon}>
                <Icon name="camera" size={30} color={COLORS.brandAccent} />
              </View>
              <Text style={styles.panelTitle}>
                Allow Camera Access to Scan Passes
              </Text>
              <Text style={styles.panelText}>
                {isPermissionBlocked
                  ? 'Camera access is turned off for GatePass. Open Settings and switch on Camera to scan passes.'
                  : 'GatePass uses the camera only to read worker QR passes. No photos or videos are saved.'}
              </Text>
              {isPermissionBlocked ? (
                <AppButton
                  label="Open iPhone Settings"
                  icon="external"
                  size="md"
                  onPress={handleOpenSettings}
                  style={styles.panelButton}
                />
              ) : (
                <AppButton
                  label="Enable Camera Access"
                  icon="camera"
                  size="md"
                  onPress={handleRequestPermission}
                  style={styles.panelButton}
                />
              )}
              {isPermissionBlocked ? (
                <AppButton
                  label="Request Permission Again"
                  variant="ghost"
                  size="sm"
                  onPress={handleRequestPermission}
                />
              ) : null}
            </View>
          ) : !device ? (
            <View style={styles.panel}>
              <View style={styles.panelIcon}>
                <Icon name="camera" size={30} color={COLORS.brandAccent} />
              </View>
              <Text style={styles.panelTitle}>No Back Camera Found</Text>
              <Text style={styles.panelText}>
                Live scanning needs a physical iPhone. The Simulator has no
                camera, so use{' '}
                {isEvacuationActive ? 'Manual mark safe' : 'Manual check-in'} or
                the practice triggers below.
              </Text>
            </View>
          ) : (
            <>
              <Camera
                style={StyleSheet.absoluteFill}
                device={device}
                // Results would be hidden behind the sheet, so pause scanning.
                isActive={isActiveTab && !isManualSheetOpen && !candidate}
                codeScanner={codeScanner}
              />
              <ScanReticle isLocked={isScanLocked} />
            </>
          )}
        </View>

        <View style={styles.actionRow}>
          <AppButton
            label={isEvacuationActive ? 'Manual mark safe' : 'Manual check-in'}
            icon={isEvacuationActive ? 'shield' : 'user'}
            variant="outline"
            size="md"
            onPress={openManualSheet}
            style={styles.flex}
          />
          {!isEvacuationActive && onOpenSiteLeadMode ? (
            <AppButton
              label="Site Lead mode"
              icon="listChecks"
              variant="secondary"
              size="md"
              onPress={onOpenSiteLeadMode}
              style={styles.flex}
            />
          ) : null}
        </View>

        {isEvacuationActive ? (
          <>
            <MarkedSafeList
              entries={markedSafeWorkers}
              onSelect={selectSafeWorker}
            />
            <EvacuationHeadcountCard
              headcount={getEvacuationHeadcount(
                knownWorkers,
                markedSafeWorkers,
                APP_CONFIG.CURRENT_SITE_ID,
              )}
              onMarkSafe={handleSelectCandidate}
            />
          </>
        ) : null}

        <ScannerActivityCard
          entries={activityLog}
          onSiteWorkers={onSiteWorkers}
          onSelectEntry={selectEntry}
          onSelectWorker={selectWorker}
          onSeeAll={isEvacuationActive ? undefined : onOpenActivityLog}
        />

        {__DEV__ ? (
          <PracticeTriggersCard
            isEvacuationActive={isEvacuationActive}
            simulateValidScan={simulateValidScan}
            simulateExpiredScan={simulateExpiredScan}
            simulateWrongSiteScan={simulateWrongSiteScan}
            simulateInvalidScan={simulateInvalidScan}
            simulateEvacuationQrScan={simulateEvacuationQrScan}
          />
        ) : null}
      </ScrollView>

      {scanFeedback ? (
        <ScanResultPopup
          key={scanFeedback.id}
          feedback={scanFeedback}
          onScanNext={handleScanAgain}
          onDismiss={dismissFeedback}
        />
      ) : null}

      <ActivityDetailSheet
        entry={selectedEntry}
        worker={selectedWorker}
        onViewWorker={selectWorker}
        onClose={closeDetails}
      />
      <ManualCheckInSheet
        visible={isManualSheetOpen && !isEvacuationActive}
        workers={knownWorkers}
        onClose={closeManualSheet}
        onSubmit={(worker, action) => {
          closeManualSheet();
          submitManualCheck(worker, action);
        }}
      />

      <ManualMarkSafeSheet
        isSearchOpen={isManualSheetOpen && isEvacuationActive}
        candidate={isEvacuationActive ? candidate : null}
        workers={knownWorkers}
        markedSafe={markedSafeWorkers}
        onSelect={handleSelectCandidate}
        onConfirm={handleConfirmSafe}
        onCancelConfirm={clearCandidate}
        onClose={closeManualSheet}
      />
      <SafeWorkerSheet
        entry={isEvacuationActive ? safeEntry : null}
        worker={knownWorkers.find(({ workerId }) => workerId === safeWorkerId)}
        onClose={clearSafeWorker}
      />

      {isEvacuationActive ? (
        <ConfirmSheet
          visible={isEndSheetOpen}
          icon="shield"
          title="End Evacuation?"
          message="This clears the alarm on every worker’s phone, shows them the all-clear and restores normal navigation."
          confirmLabel="End Evacuation"
          confirmAccessibilityLabel="Confirm end evacuation"
          loading={isEndingEvacuation}
          onConfirm={() => {
            handleConfirmEndEvacuation().catch(() => undefined);
          }}
          onCancel={() => setIsEndSheetOpen(false)}
          testID="end-evacuation-sheet"
        />
      ) : null}
    </View>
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
    paddingBottom: SPACING.xxl,
  },
  flex: {
    flex: 1,
  },
  actionRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  viewfinder: {
    borderRadius: RADIUS.xl,
    overflow: 'hidden',
    backgroundColor: COLORS.brandNavy,
  },
  panel: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.xl,
    gap: SPACING.md,
  },
  panelIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: COLORS.brandAccentTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  panelTitle: {
    ...TYPOGRAPHY.heading,
    color: COLORS.white,
    textAlign: 'center',
  },
  panelText: {
    ...TYPOGRAPHY.body,
    color: COLORS.textOnDarkMuted,
    textAlign: 'center',
  },
  panelButton: {
    alignSelf: 'stretch',
    marginTop: SPACING.xs,
  },
  evacuationCard: {
    gap: SPACING.md,
    backgroundColor: COLORS.dangerLight,
    borderColor: COLORS.dangerBorder,
  },
  evacuationTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
  },
  evacuationIcon: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.dangerBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  evacuationTitle: {
    ...TYPOGRAPHY.heading,
    fontSize: 16,
    color: COLORS.dangerDark,
  },
  evacuationSubtitle: {
    ...TYPOGRAPHY.body,
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.dangerDeep,
    marginTop: 2,
  },
});
