import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { useTabletLayout } from '../hooks/use-tablet-layout';
import { KioskCameraPermissionState } from '../types/visitor';
import { CustomCard } from './custom-card';
import { Icon } from './icon';
import { VisitorNotice } from './visitor-notice';

export interface QrDemoTrigger {
  id: string;
  label: string;
  accessibilityLabel: string;
  payload: string;
}

interface VisitorQrScannerCardProps {
  eyebrow: string;
  frameTitle: string;
  fallbackText: string;
  demoLabel?: string;
  demoTriggers: readonly QrDemoTrigger[];
  emptyDemoMessage?: string;
  error?: string | null;
  permissionStatus?: KioskCameraPermissionState;
  onRequestPermission?: () => void;
  onOpenSettings?: () => void;
  onManualFallback?: () => void;
  onScan: (rawQr: string) => void;
  testID?: string;
}

/**
 * Shared camera-safe QR scanner frame with 4-corner reticle, lightweight
 * permission fallback controls, and dev/demo QR scan triggers.
 */
export function VisitorQrScannerCard({
  eyebrow,
  frameTitle,
  fallbackText,
  demoLabel = 'Dev / demo QR scan triggers',
  demoTriggers,
  emptyDemoMessage,
  error,
  permissionStatus = 'unavailable',
  onRequestPermission,
  onOpenSettings,
  onManualFallback,
  onScan,
  testID,
}: VisitorQrScannerCardProps) {
  const { isTablet, minTouchTarget } = useTabletLayout();
  const isDenied = permissionStatus === 'denied';
  const isPromptable = permissionStatus === 'not-determined';

  return (
    <CustomCard
      style={[styles.card, isTablet && styles.cardTablet]}
      testID={testID}
    >
      <Text style={styles.sectionEyebrow}>{eyebrow}</Text>
      <View style={[styles.cameraFrame, isTablet && styles.cameraFrameTablet]}>
        {isDenied ? (
          <View
            style={styles.permissionFallback}
            testID="camera-permission-denied"
          >
            <Icon name="camera" size={34} color={COLORS.brandAccent} />
            <Text style={styles.cameraTitle}>Camera access denied</Text>
            <Text style={styles.cameraFallbackText}>
              Enable camera permission in Settings or enter your VIS- / BK- ID
              manually.
            </Text>
            <View style={styles.permissionActions}>
              {onOpenSettings ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Open camera settings"
                  onPress={onOpenSettings}
                  style={({ pressed }) => [
                    styles.permissionButton,
                    { minHeight: minTouchTarget - 4 },
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.permissionButtonText}>Open Settings</Text>
                </Pressable>
              ) : null}
              {onManualFallback ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Enter ID manually"
                  onPress={onManualFallback}
                  style={({ pressed }) => [
                    styles.permissionSecondary,
                    { minHeight: minTouchTarget - 4 },
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.permissionSecondaryText}>
                    Manual Entry
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        ) : (
          <>
            <View style={styles.reticle}>
              <View style={[styles.corner, styles.cornerTL]} />
              <View style={[styles.corner, styles.cornerTR]} />
              <View style={[styles.corner, styles.cornerBL]} />
              <View style={[styles.corner, styles.cornerBR]} />
              <Icon
                name="qr"
                size={isTablet ? 48 : 44}
                color={COLORS.brandAccent}
                strokeWidth={1.6}
              />
            </View>
            <Text style={styles.cameraTitle}>{frameTitle}</Text>
            <Text style={styles.cameraFallbackText}>{fallbackText}</Text>
            {isPromptable && onRequestPermission ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Enable camera scanner"
                onPress={onRequestPermission}
                style={({ pressed }) => [
                  styles.permissionButton,
                  { minHeight: minTouchTarget - 4 },
                  pressed && styles.pressed,
                ]}
              >
                <Icon name="camera" size={15} color={COLORS.white} />
                <Text style={styles.permissionButtonText}>Enable Camera</Text>
              </Pressable>
            ) : null}
          </>
        )}
      </View>

      <View style={styles.demoScanSection}>
        <Text style={styles.demoScanLabel}>{demoLabel}</Text>
        {demoTriggers.length > 0 ? (
          <View style={styles.demoScanRow}>
            {demoTriggers.map(trigger => (
              <Pressable
                key={trigger.id}
                accessibilityRole="button"
                accessibilityLabel={trigger.accessibilityLabel}
                onPress={() => onScan(trigger.payload)}
                style={({ pressed }) => [
                  styles.demoScanChip,
                  { minHeight: minTouchTarget - 4 },
                  pressed && styles.pressed,
                ]}
              >
                <Icon name="scan" size={15} color={COLORS.primary} />
                <Text numberOfLines={1} style={styles.demoScanText}>
                  {trigger.label}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : emptyDemoMessage ? (
          <Text style={styles.emptyDemoText}>{emptyDemoMessage}</Text>
        ) : null}
      </View>

      {error ? <VisitorNotice message={error} /> : null}
    </CustomCard>
  );
}

const CORNER_SIZE = 22;
const CORNER_WIDTH = 3;

const styles = StyleSheet.create({
  card: {
    gap: SPACING.md,
  },
  cardTablet: {
    padding: SPACING.lg + 4,
    borderRadius: RADIUS.xl,
  },
  sectionEyebrow: {
    ...TYPOGRAPHY.overline,
    color: COLORS.primary,
    letterSpacing: 1.2,
  },
  cameraFrame: {
    minHeight: 184,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.brandNavy,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  cameraFrameTablet: {
    minHeight: 192,
  },
  reticle: {
    width: 100,
    height: 100,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  corner: {
    position: 'absolute',
    width: CORNER_SIZE,
    height: CORNER_SIZE,
    borderColor: COLORS.white,
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderTopWidth: CORNER_WIDTH,
    borderLeftWidth: CORNER_WIDTH,
    borderTopLeftRadius: RADIUS.sm,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderTopWidth: CORNER_WIDTH,
    borderRightWidth: CORNER_WIDTH,
    borderTopRightRadius: RADIUS.sm,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: CORNER_WIDTH,
    borderLeftWidth: CORNER_WIDTH,
    borderBottomLeftRadius: RADIUS.sm,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: CORNER_WIDTH,
    borderRightWidth: CORNER_WIDTH,
    borderBottomRightRadius: RADIUS.sm,
  },
  cameraTitle: {
    ...TYPOGRAPHY.subheading,
    color: COLORS.white,
    textAlign: 'center',
  },
  cameraFallbackText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textOnDarkMuted,
    textAlign: 'center',
    maxWidth: 320,
  },
  permissionFallback: {
    alignItems: 'center',
    gap: SPACING.sm,
  },
  permissionActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
  permissionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primary,
  },
  permissionButtonText: {
    ...TYPOGRAPHY.label,
    color: COLORS.white,
    fontWeight: '700',
  },
  permissionSecondary: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.brandNavySoft,
    borderWidth: 1,
    borderColor: COLORS.hairlineOnDark,
  },
  permissionSecondaryText: {
    ...TYPOGRAPHY.label,
    color: COLORS.textOnDark,
  },
  demoScanSection: {
    gap: SPACING.xs + 2,
  },
  demoScanLabel: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textMuted,
  },
  demoScanRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  demoScanChip: {
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
  },
  demoScanText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.primaryPressed,
    fontWeight: '700',
    flexShrink: 1,
  },
  emptyDemoText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
  pressed: {
    opacity: 0.78,
    transform: [{ scale: 0.99 }],
  },
});
