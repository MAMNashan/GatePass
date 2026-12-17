import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { Icon, IconName } from './icon';
import { BadgeTone, StatusBadge } from './status-badge';

interface ListRowProps {
  title: string;
  subtitle: string;
  rightText?: string;
  badge?: string;
  badgeTone?: BadgeTone;
  /** Optional leading icon tile. */
  icon?: IconName;
  onPress?: () => void;
}

export function ListRow({
  title,
  subtitle,
  rightText,
  badge,
  badgeTone = 'neutral',
  icon,
  onPress,
}: ListRowProps) {
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        pressed && onPress && styles.pressed,
      ]}
    >
      {icon ? (
        <View style={styles.iconTile}>
          <Icon name={icon} size={18} color={COLORS.primary} />
        </View>
      ) : null}
      <View style={styles.copy}>
        <Text numberOfLines={1} style={styles.title}>
          {title}
        </Text>
        <Text numberOfLines={2} style={styles.subtitle}>
          {subtitle}
        </Text>
      </View>
      {rightText || badge ? (
        <View style={styles.right}>
          {rightText ? <Text style={styles.rightText}>{rightText}</Text> : null}
          {badge ? <StatusBadge label={badge} tone={badgeTone} /> : null}
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.md,
  },
  iconTile: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primaryLight,
  },
  copy: {
    flex: 1,
    gap: 2,
  },
  title: {
    ...TYPOGRAPHY.subheading,
  },
  subtitle: {
    ...TYPOGRAPHY.caption,
  },
  right: {
    alignItems: 'flex-end',
    gap: SPACING.xs,
  },
  rightText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
  pressed: {
    opacity: 0.65,
  },
});
