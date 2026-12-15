import React, { useEffect, useRef } from 'react';
import {
  Animated,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Camera } from 'react-native-vision-camera';
import { ActivityRow } from '../components/activity-row';
import { CustomButton } from '../components/custom-button';
import { CustomCard } from '../components/custom-card';
import { Icon } from '../components/icon';
import { ScreenHeader } from '../components/screen-header';
import { StatusBadge } from '../components/status-badge';
import { APP_CONFIG } from '../constants/config';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { useGateScanner } from '../hooks/use-gate-scanner';
import { ScanFeedback } from '../types/gatepass';
import { formatTime } from '../utils/date-formatter';

interface GateScannerScreenProps {
  isActiveTab: boolean;
  onOpenActivityLog: () => void;
}

export function GateScannerScreen({
  isActiveTab,
  onOpenActivityLog,
}: GateScannerScreenProps) {
  const { width } = useWindowDimensions();
  const viewfinderHeight = Math.min(Math.max(width - 32, 280), 380);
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
  } = useGateScanner(isActiveTab);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <ScreenHeader
        title="Gate Scanner"
        subtitle={`Checkpoint · ${APP_CONFIG.CURRENT_SITE_ID}`}
        right={
          <StatusBadge
            label={cameraReady ? 'Camera ready' : 'Camera off'}
            tone={cameraReady ? 'success' : 'warning'}
          />
        }
      />

      {/* Viewfinder / permission panel */}
      <View style={[styles.viewfinder, { height: viewfinderHeight }]}>
        {!hasPermission ? (
          <View style={styles.panel}>
            <View style={styles.panelIcon}>
              <Icon name="camera" size={30} color={COLORS.brandCyan} />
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
              <CustomButton
                title="Open iPhone Settings"
                icon="external"
                onPress={handleOpenSettings}
                style={styles.panelButton}
              />
            ) : (
              <CustomButton
                title="Enable Camera Access"
                icon="camera"
                onPress={handleRequestPermission}
                style={styles.panelButton}
              />
            )}
            {isPermissionBlocked ? (
              <CustomButton
                title="Request Permission Again"
                variant="ghost"
                size="sm"
                onPress={handleRequestPermission}
              />
            ) : null}
          </View>
        ) : !device ? (
          <View style={styles.panel}>
            <View style={styles.panelIcon}>
              <Icon name="camera" size={30} color={COLORS.brandCyan} />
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
            <View pointerEvents="none" style={styles.reticleOverlay}>
              <View style={styles.liveChip}>
                <View
                  style={[
                    styles.liveDot,
                    {
                      backgroundColor: isScanLocked
                        ? COLORS.warningBorder
                        : COLORS.brandGreen,
                    },
                  ]}
                />
                <Text style={styles.liveChipText}>
                  {isScanLocked ? 'Checking pass…' : 'Scanning'}
                </Text>
              </View>
              <View style={styles.reticle}>
                <View style={[styles.corner, styles.cornerTL]} />
                <View style={[styles.corner, styles.cornerTR]} />
                <View style={[styles.corner, styles.cornerBL]} />
                <View style={[styles.corner, styles.cornerBR]} />
              </View>
              <Text style={styles.reticleHint}>
                Point at the worker's QR pass
              </Text>
            </View>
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
            <CustomButton
              title="Valid W001"
              variant="outline"
              size="sm"
              onPress={simulateValidScan}
              style={styles.devBtn}
            />
            <CustomButton
              title="Expired QR"
              variant="outline"
              size="sm"
              onPress={simulateExpiredScan}
              style={styles.devBtn}
            />
            <CustomButton
              title="Wrong Site"
              variant="outline"
              size="sm"
              onPress={simulateWrongSiteScan}
              style={styles.devBtn}
            />
            <CustomButton
              title="Bad Format"
              variant="outline"
              size="sm"
              onPress={simulateInvalidScan}
              style={styles.devBtn}
            />
          </View>
        </CustomCard>
      ) : null}

      <CustomCard>
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, styles.flex]}>
            Recent activity
          </Text>
          <CustomButton
            title="See all"
            variant="ghost"
            size="sm"
            onPress={onOpenActivityLog}
          />
        </View>
        {latestEntries.length === 0 ? (
          <Text style={styles.emptyText}>
            No scans yet. Valid passes switch the worker between checked in and
            checked out.
          </Text>
        ) : (
          latestEntries.map((entry, index) => (
            <ActivityRow key={entry.id} entry={entry} isFirst={index === 0} />
          ))
        )}
      </CustomCard>
    </ScrollView>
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
              ? feedback.action === 'CHECK_IN'
                ? 'Employee Checked In'
                : 'Employee Checked Out'
              : feedback.reason}
          </Text>
        </View>
      </View>

      <View style={styles.resultDetails}>
        <ResultDetail
          label="WORKER"
          value={
            feedback.workerId
              ? `${feedback.workerId}${name ? ` · ${name}` : ''}`
              : '—'
          }
        />
        <ResultDetail label="SITE" value={feedback.siteId ?? '—'} />
        <ResultDetail label="TIME" value={formatTime(feedback.scannedAt)} />
      </View>

      <CustomButton
        title="Scan next pass"
        icon="scan"
        variant={allowed ? 'secondary' : 'danger'}
        size="sm"
        onPress={onScanAgain}
      />
    </Animated.View>
  );
}

function ResultDetail({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

const CORNER = 34;
const CORNER_WIDTH = 4;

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
    backgroundColor: 'rgba(56, 189, 248, 0.14)',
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
  reticleOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: SPACING.lg,
    backgroundColor: 'rgba(11, 27, 58, 0.18)',
  },
  liveChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
    backgroundColor: 'rgba(11, 27, 58, 0.72)',
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  liveChipText: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: '700',
  },
  reticle: {
    width: 210,
    height: 210,
  },
  corner: {
    position: 'absolute',
    width: CORNER,
    height: CORNER,
    borderColor: COLORS.white,
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderTopWidth: CORNER_WIDTH,
    borderLeftWidth: CORNER_WIDTH,
    borderTopLeftRadius: RADIUS.lg,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderTopWidth: CORNER_WIDTH,
    borderRightWidth: CORNER_WIDTH,
    borderTopRightRadius: RADIUS.lg,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: CORNER_WIDTH,
    borderLeftWidth: CORNER_WIDTH,
    borderBottomLeftRadius: RADIUS.lg,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: CORNER_WIDTH,
    borderRightWidth: CORNER_WIDTH,
    borderBottomRightRadius: RADIUS.lg,
  },
  reticleHint: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: '600',
    backgroundColor: 'rgba(11, 27, 58, 0.72)',
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
    overflow: 'hidden',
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
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  resultHeadline: {
    ...TYPOGRAPHY.subheading,
    marginTop: 2,
  },
  resultDetails: {
    backgroundColor: 'rgba(255,255,255,0.7)',
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    gap: 6,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  detailLabel: {
    ...TYPOGRAPHY.overline,
  },
  detailValue: {
    flex: 1,
    textAlign: 'right',
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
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
  devBtn: {
    flexGrow: 1,
    minWidth: '45%',
  },
  emptyText: {
    ...TYPOGRAPHY.body,
    marginTop: SPACING.sm,
  },
});
