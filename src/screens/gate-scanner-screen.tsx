import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Camera } from 'react-native-vision-camera';
import { ActivityDetailSheet } from '../components/activity-detail-sheet';
import { ActivityRow } from '../components/activity-row';
import { AppButton } from '../components/app-button';
import { ConfirmSheet } from '../components/confirm-sheet';
import { CustomCard } from '../components/custom-card';
import { Icon, IconName } from '../components/icon';
import { MarkedSafeList } from '../components/marked-safe-list';
import { ScanReticle } from '../components/scan-reticle';
import { ScreenHeader } from '../components/screen-header';
import { StatusBadge } from '../components/status-badge';
import { APP_CONFIG } from '../constants/config';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { useGateScanner } from '../hooks/use-gate-scanner';
import { useSelection } from '../hooks/use-selection';
import { useAlarmStore } from '../store/use-alarm-store';
import { ActivityLogEntry, ScanFeedback } from '../types/gatepass';
import { formatTime } from '../utils/date-formatter';

interface GateScannerScreenProps {
  isActiveTab: boolean;
  onOpenActivityLog: () => void;
  isEvacuationActive?: boolean;
  onEndEvacuation?: () => Promise<void> | void;
}

export function GateScannerScreen({
  isActiveTab,
  onOpenActivityLog,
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
    recentEntries: latestEntries,
    codeScanner,
    handleRequestPermission,
    handleOpenSettings,
    handleScanAgain,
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
    selected: selectedEntry,
    select: selectEntry,
    clear: closeEntry,
  } = useSelection<ActivityLogEntry>();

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
    <>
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
        ) : null}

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
                camera, so use the practice triggers below.
              </Text>
            </View>
          ) : (
            <>
              <Camera
                style={StyleSheet.absoluteFill}
                device={device}
                isActive={isActiveTab && hasPermission}
                codeScanner={codeScanner}
              />
              <ScanReticle isLocked={isScanLocked} />
            </>
          )}
        </View>

        {scanFeedback ? (
          <ScanResultCard
            key={scanFeedback.id}
            feedback={scanFeedback}
            onScanAgain={handleScanAgain}
          />
        ) : null}

        {isEvacuationActive ? (
          <MarkedSafeList entries={markedSafeWorkers} />
        ) : null}

        {__DEV__ ? (
          <CustomCard style={styles.devCard}>
            <View style={styles.sectionHeader}>
              <Icon name="flask" size={18} color={COLORS.textMuted} />
              <Text style={styles.sectionTitle}>Practice triggers</Text>
              <Text style={styles.devTag}>DEV ONLY</Text>
            </View>
            <Text style={styles.devSubtitle}>
              Test every result without printing QR codes.
            </Text>
            <View style={styles.devGrid}>
              <PracticeTile
                icon="check"
                label="Valid pass"
                caption="W001 · SITE-1"
                tint={COLORS.success}
                tintBackground={COLORS.successLight}
                onPress={simulateValidScan}
              />
              <PracticeTile
                icon="activity"
                label="Expired"
                caption="Older than 30 s"
                tint={COLORS.warning}
                tintBackground={COLORS.warningLight}
                onPress={simulateExpiredScan}
              />
              <PracticeTile
                icon="mapPin"
                label="Wrong site"
                caption="SITE-2 pass"
                tint={COLORS.danger}
                tintBackground={COLORS.dangerLight}
                onPress={simulateWrongSiteScan}
              />
              <PracticeTile
                icon="x"
                label="Bad format"
                caption="Not a GatePass QR"
                tint={COLORS.danger}
                tintBackground={COLORS.dangerLight}
                onPress={simulateInvalidScan}
              />
              {isEvacuationActive ? (
                <PracticeTile
                  icon="shield"
                  label="Evac QR"
                  caption="W001 · Active alarm"
                  tint={COLORS.success}
                  tintBackground={COLORS.successLight}
                  onPress={simulateEvacuationQrScan}
                />
              ) : null}
            </View>
          </CustomCard>
        ) : null}

        <CustomCard>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, styles.flex]}>
              Recent activity
            </Text>
            {!isEvacuationActive ? (
              <AppButton
                label="See all"
                variant="ghost"
                size="sm"
                onPress={onOpenActivityLog}
              />
            ) : null}
          </View>
          {latestEntries.length === 0 ? (
            <Text style={styles.emptyText}>
              No scans yet. Valid passes switch the worker between checked in
              and checked out.
            </Text>
          ) : (
            latestEntries.map((entry, index) => (
              <ActivityRow
                key={entry.id}
                entry={entry}
                showAvatar
                isFirst={index === 0}
                onPress={() => selectEntry(entry)}
              />
            ))
          )}
        </CustomCard>
      </ScrollView>

      <ActivityDetailSheet entry={selectedEntry} onClose={closeEntry} />

      {isEvacuationActive ? (
        <ConfirmSheet
          visible={isEndSheetOpen}
          icon="shield"
          title="End Evacuation?"
          message="This clears the active evacuation alarm for the site and restores normal navigation."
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
    </>
  );
}

interface PracticeTileProps {
  icon: IconName;
  label: string;
  caption: string;
  tint: string;
  tintBackground: string;
  onPress: () => void;
}

/** One dev-only practice trigger, styled by the result it simulates. */
function PracticeTile({
  icon,
  label,
  caption,
  tint,
  tintBackground,
  onPress,
}: PracticeTileProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Simulate ${label.toLowerCase()}`}
      onPress={onPress}
      style={({ pressed }) => [styles.devTile, pressed && styles.pressed]}
    >
      <View style={[styles.devTileIcon, { backgroundColor: tintBackground }]}>
        <Icon name={icon} size={16} color={tint} strokeWidth={2.4} />
      </View>
      <View style={styles.flex}>
        <Text style={styles.devTileLabel}>{label}</Text>
        <Text style={styles.devTileCaption} numberOfLines={1}>
          {caption}
        </Text>
      </View>
    </Pressable>
  );
}

interface ScanResultCardProps {
  feedback: ScanFeedback;
  onScanAgain: () => void;
}

/** Big ALLOWED / DENIED result. Pops in each time a new scan is processed. */
function ScanResultCard({ feedback, onScanAgain }: ScanResultCardProps) {
  const appear = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.spring(appear, {
      toValue: 1,
      friction: 7,
      tension: 80,
      useNativeDriver: true,
    }).start();
  }, [appear]);

  const allowed = feedback.status === 'ALLOWED';
  const tint = allowed ? COLORS.success : COLORS.danger;
  const name = feedback.workerName?.replace(' (Sample)', '');

  return (
    <Animated.View
      accessibilityLiveRegion="polite"
      style={[
        styles.resultCard,
        allowed ? styles.allowedCard : styles.deniedCard,
        {
          opacity: appear,
          transform: [
            {
              scale: appear.interpolate({
                inputRange: [0, 1],
                outputRange: [0.94, 1],
              }),
            },
          ],
        },
      ]}
    >
      <View style={styles.resultTop}>
        <View style={[styles.resultIcon, { backgroundColor: tint }]}>
          <Icon
            name={allowed ? 'check' : 'x'}
            size={30}
            color={COLORS.white}
            strokeWidth={3}
          />
        </View>
        <View style={styles.flex}>
          <Text style={[styles.resultStatus, { color: tint }]}>
            {allowed ? 'ALLOWED' : 'DENIED'}
          </Text>
          <Text style={styles.resultHeadline}>
            {allowed
              ? feedback.headline ??
                (feedback.action === 'CHECK_IN'
                  ? 'Employee Checked In'
                  : 'Employee Checked Out')
              : feedback.reason}
          </Text>
        </View>
      </View>

      <View style={styles.resultDetails}>
        <ResultDetail icon="user" label="Worker" value={name ?? '—'} />
        <ResultDetail
          icon="idCard"
          label="Worker ID"
          value={feedback.workerId ?? '—'}
          isIdentifier
        />
        <ResultDetail
          icon="mapPin"
          label="Site"
          value={feedback.siteId ?? '—'}
        />
        <ResultDetail
          icon="activity"
          label="Time"
          value={formatTime(feedback.scannedAt)}
        />
      </View>

      <AppButton
        label="Scan next pass"
        icon="scan"
        variant="glass"
        size="md"
        onPress={onScanAgain}
      />
    </Animated.View>
  );
}

interface ResultDetailProps {
  icon: IconName;
  label: string;
  value: string;
  isIdentifier?: boolean;
}

function ResultDetail({ icon, label, value, isIdentifier }: ResultDetailProps) {
  return (
    <View style={styles.detailRow}>
      <Icon name={icon} size={15} color={COLORS.textMuted} />
      <Text style={styles.detailLabel}>{label}</Text>
      <Text
        style={[styles.detailValue, isIdentifier && styles.detailIdentifier]}
        numberOfLines={1}
      >
        {value}
      </Text>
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
  resultCard: {
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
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
  resultTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  resultIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultStatus: {
    ...TYPOGRAPHY.title,
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  resultHeadline: {
    ...TYPOGRAPHY.subheading,
    marginTop: 2,
  },
  resultDetails: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    gap: SPACING.sm,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  detailLabel: {
    ...TYPOGRAPHY.label,
    color: COLORS.textMuted,
  },
  detailValue: {
    ...TYPOGRAPHY.subheading,
    flex: 1,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  detailIdentifier: {
    ...TYPOGRAPHY.identifier,
    fontSize: 15,
    lineHeight: 20,
  },
  pressed: {
    opacity: 0.6,
  },
  devCard: {
    gap: SPACING.sm,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  sectionTitle: {
    ...TYPOGRAPHY.heading,
    fontSize: 16,
  },
  devTag: {
    marginLeft: 'auto',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: COLORS.warning,
    backgroundColor: COLORS.warningLight,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
    borderRadius: RADIUS.sm,
    overflow: 'hidden',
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
  devTile: {
    flexGrow: 1,
    flexBasis: '45%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    padding: SPACING.sm + 2,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceAlt,
  },
  devTileIcon: {
    width: 32,
    height: 32,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  devTileLabel: {
    ...TYPOGRAPHY.label,
    color: COLORS.textPrimary,
  },
  devTileCaption: {
    ...TYPOGRAPHY.caption,
    fontSize: 11,
  },
  emptyText: {
    ...TYPOGRAPHY.body,
    marginTop: SPACING.sm,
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
