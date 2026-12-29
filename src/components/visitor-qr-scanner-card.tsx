import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { useKioskLayout } from '../hooks/use-kiosk-layout';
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
  onScan: (rawQr: string) => void;
  testID?: string;
}

/**
 * Shared camera-safe QR scanner frame with 4-corner reticle, simulator/permission
 * fallback copy, and dev/demo QR scan triggers. Reused across Pre-registered and Sign Out.
 */
export function VisitorQrScannerCard({
  eyebrow,
  frameTitle,
  fallbackText,
  demoLabel = 'Dev / demo QR scan triggers',
  demoTriggers,
  emptyDemoMessage,
  error,
  onScan,
  testID,
}: VisitorQrScannerCardProps) {
  const { isTablet } = useKioskLayout();

  return (
    <CustomCard
      style={[styles.card, isTablet && styles.cardTablet]}
      testID={testID}
    >
      <Text style={styles.sectionEyebrow}>{eyebrow}</Text>
      <View style={[styles.cameraFrame, isTablet && styles.cameraFrameTablet]}>
        <View style={styles.reticle}>
          <View style={[styles.corner, styles.cornerTL]} />
          <View style={[styles.corner, styles.cornerTR]} />
          <View style={[styles.corner, styles.cornerBL]} />
          <View style={[styles.corner, styles.cornerBR]} />
          <Icon
            name="qr"
            size={isTablet ? 52 : 44}
            color={COLORS.brandAccent}
            strokeWidth={1.6}
          />
        </View>
        <Text style={styles.cameraTitle}>{frameTitle}</Text>
        <Text style={styles.cameraFallbackText}>{fallbackText}</Text>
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

const CORNER_SIZE = 24;
const CORNER_WIDTH = 3;

const styles = StyleSheet.create({
  card: {
    gap: SPACING.md,
  },
  cardTablet: {
    padding: SPACING.xl,
    borderRadius: RADIUS.xl,
  },
  sectionEyebrow: {
    ...TYPOGRAPHY.overline,
    color: COLORS.primary,
    letterSpacing: 1.2,
  },
  cameraFrame: {
    minHeight: 204,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.brandNavy,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.lg,
    gap: SPACING.sm + 2,
  },
  cameraFrameTablet: {
    minHeight: 214,
  },
  reticle: {
    width: 112,
    height: 112,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.xs,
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
    minHeight: 44,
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
