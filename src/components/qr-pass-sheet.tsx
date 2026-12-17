import React from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { AppButton } from './app-button';
import { BottomSheet } from './bottom-sheet';
import { Icon } from './icon';

interface QrPassSheetProps {
  visible: boolean;
  onClose: () => void;
  serializedQr: string;
  name: string;
  workerId: string;
  siteId: string;
  secondsLeft: number;
  /** 0–1 share of the pass validity that is left. */
  progress: number;
  isExpiringSoon: boolean;
}

/** Enlarged, live-refreshing QR pass for easier scanning at the gate. */
export function QrPassSheet({
  visible,
  onClose,
  serializedQr,
  name,
  workerId,
  siteId,
  secondsLeft,
  progress,
  isExpiringSoon,
}: QrPassSheetProps) {
  const { width } = useWindowDimensions();
  const qrSize = Math.min(width - 120, 300);
  const tint = isExpiringSoon ? COLORS.warning : COLORS.primary;

  return (
    <BottomSheet visible={visible} onClose={onClose} testID="qr-pass-sheet">
      <View style={styles.identity}>
        <Text style={styles.name} numberOfLines={1}>
          {name}
        </Text>
        <View style={styles.metaRow}>
          <Text style={styles.workerId}>{workerId}</Text>
          <View style={styles.dot} />
          <Icon name="mapPin" size={13} color={COLORS.textMuted} />
          <Text style={styles.site}>{siteId}</Text>
        </View>
      </View>

      <View
        style={styles.qrFrame}
        accessibilityLabel="Enlarged worker access QR code"
      >
        <QRCode
          value={serializedQr}
          size={qrSize}
          backgroundColor={COLORS.white}
          color={COLORS.brandNavy}
          ecl="M"
        />
      </View>

      <View style={styles.countdown}>
        <View style={styles.track}>
          <View
            style={[
              styles.fill,
              { width: `${progress * 100}%`, backgroundColor: tint },
            ]}
          />
        </View>
        <Text style={[styles.countdownText, { color: tint }]}>
          {isExpiringSoon
            ? `New code in ${secondsLeft}s`
            : `Valid for ${secondsLeft}s · refreshes automatically`}
        </Text>
      </View>

      <AppButton label="Done" onPress={onClose} />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  identity: {
    alignItems: 'center',
    gap: SPACING.xs,
  },
  name: {
    ...TYPOGRAPHY.heading,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs + 2,
  },
  workerId: {
    ...TYPOGRAPHY.identifier,
    fontSize: 14,
    lineHeight: 18,
    color: COLORS.textSecondary,
  },
  dot: {
    width: 3,
    height: 3,
    borderRadius: 2,
    backgroundColor: COLORS.borderStrong,
  },
  site: {
    ...TYPOGRAPHY.label,
    letterSpacing: 0.6,
  },
  qrFrame: {
    alignSelf: 'center',
    padding: SPACING.lg,
    borderRadius: RADIUS.xl,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  countdown: {
    gap: SPACING.sm,
    alignItems: 'center',
  },
  track: {
    alignSelf: 'stretch',
    height: 6,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.border,
    overflow: 'hidden',
  },
  fill: {
    height: 6,
    borderRadius: RADIUS.full,
  },
  countdownText: {
    ...TYPOGRAPHY.label,
    fontVariant: ['tabular-nums'],
  },
});
