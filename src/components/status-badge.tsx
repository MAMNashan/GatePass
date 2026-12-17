import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS, RADIUS, SPACING } from '../constants/theme';

export type BadgeTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

interface StatusBadgeProps {
  label: string;
  tone?: BadgeTone;
}

export function StatusBadge({ label, tone = 'neutral' }: StatusBadgeProps) {
  return (
    <View style={[styles.badge, toneContainerStyles[tone]]}>
      <View style={[styles.dot, toneDotStyles[tone]]} />
      <Text style={[styles.label, toneTextStyles[tone]]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: SPACING.xs + 1,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    gap: 6,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
  },
});

const toneContainerStyles = StyleSheet.create({
  neutral: {
    backgroundColor: COLORS.surfaceAlt,
    borderColor: COLORS.border,
  },
  info: {
    backgroundColor: COLORS.primaryLight,
    borderColor: COLORS.primaryBorder,
  },
  success: {
    backgroundColor: COLORS.successLight,
    borderColor: COLORS.successBorder,
  },
  warning: {
    backgroundColor: COLORS.warningLight,
    borderColor: COLORS.warningBorder,
  },
  danger: {
    backgroundColor: COLORS.dangerLight,
    borderColor: COLORS.dangerBorder,
  },
});

const toneDotStyles = StyleSheet.create({
  neutral: { backgroundColor: COLORS.textMuted },
  info: { backgroundColor: COLORS.primary },
  success: { backgroundColor: COLORS.success },
  warning: { backgroundColor: COLORS.warning },
  danger: { backgroundColor: COLORS.danger },
});

const toneTextStyles = StyleSheet.create({
  neutral: { color: COLORS.textSecondary },
  info: { color: COLORS.primary },
  success: { color: COLORS.success },
  warning: { color: COLORS.warning },
  danger: { color: COLORS.danger },
});
