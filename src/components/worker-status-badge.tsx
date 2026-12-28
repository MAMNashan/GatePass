import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS, RADIUS, SPACING } from '../constants/theme';
import { WorkerDayStatus } from '../utils/attendance-summary';

interface WorkerStatusStyle {
  label: string;
  /** Avatar ring and dot. */
  accent: string;
  background: string;
  text: string;
}

export const WORKER_STATUS_STYLES: Record<WorkerDayStatus, WorkerStatusStyle> =
  {
    on_site: {
      label: 'On site',
      accent: COLORS.success,
      background: COLORS.success,
      text: COLORS.white,
    },
    checked_out: {
      label: 'Checked out',
      accent: COLORS.primary,
      background: COLORS.primaryBorder,
      text: COLORS.primaryPressed,
    },
    not_arrived: {
      label: 'Not arrived',
      accent: COLORS.textMuted,
      background: COLORS.border,
      text: COLORS.textSecondary,
    },
  };

export function WorkerStatusBadge({ status }: { status: WorkerDayStatus }) {
  const { label, background, text } = WORKER_STATUS_STYLES[status];
  return (
    <View style={[styles.badge, { backgroundColor: background }]}>
      <Text style={[styles.label, { color: text }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'center',
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: SPACING.xs,
    borderRadius: RADIUS.full,
  },
  label: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
  },
});
