import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { CustomCard } from './custom-card';
import { Icon, IconName } from './icon';

interface PracticeTriggersCardProps {
  isEvacuationActive: boolean;
  simulateValidScan: () => void;
  simulateExpiredScan: () => void;
  simulateWrongSiteScan: () => void;
  simulateInvalidScan: () => void;
  simulateEvacuationQrScan: () => void;
}

/** Dev-only scan simulator. Collapsed until tapped. */
export function PracticeTriggersCard({
  isEvacuationActive,
  simulateValidScan,
  simulateExpiredScan,
  simulateWrongSiteScan,
  simulateInvalidScan,
  simulateEvacuationQrScan,
}: PracticeTriggersCardProps) {
  const [isExpanded, setIsExpanded] = useState(false);

  return (
    <CustomCard style={styles.card} testID="practice-triggers">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Practice triggers, dev only"
        accessibilityState={{ expanded: isExpanded }}
        hitSlop={8}
        onPress={() => setIsExpanded(expanded => !expanded)}
        style={({ pressed }) => [styles.header, pressed && styles.pressed]}
      >
        <Icon name="flask" size={16} color={COLORS.textMuted} />
        <Text style={styles.title}>Practice triggers · DEV ONLY</Text>
        <View style={isExpanded && styles.chevronOpen}>
          <Icon name="chevronRight" size={18} color={COLORS.textMuted} />
        </View>
      </Pressable>
      {isExpanded ? (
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
      ) : null}
    </CustomCard>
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

const styles = StyleSheet.create({
  card: {
    paddingVertical: SPACING.md,
    gap: SPACING.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  title: {
    ...TYPOGRAPHY.label,
    flex: 1,
  },
  chevronOpen: {
    transform: [{ rotate: '90deg' }],
  },
  flex: {
    flex: 1,
  },
  pressed: {
    opacity: 0.6,
  },
  devGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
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
});
