import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { COLORS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { WorkerAttendanceSummary } from '../utils/attendance-summary';
import { formatDuration } from '../utils/date-formatter';
import { formatDayTime } from './attendance-metrics';
import { WorkerAvatar } from './worker-avatar';
import { WorkerStatusBadge } from './worker-status-badge';

interface WorkerAttendanceRowProps {
  summary: WorkerAttendanceSummary;
  isFirst?: boolean;
  onPress: () => void;
}

/** One worker in the manager's site-wide lists. */
export function WorkerAttendanceRow({
  summary,
  isFirst = false,
  onPress,
}: WorkerAttendanceRowProps) {
  const { dayStart, firstCheckInAt, totalDurationMs, workerName } = summary;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`View ${workerName} attendance`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        !isFirst && styles.divider,
        pressed && styles.pressed,
      ]}
    >
      <WorkerAvatar name={workerName} indicator={summary.currentStatus} />
      <View style={styles.copy}>
        <Text style={styles.name} numberOfLines={1}>
          {workerName}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {[summary.workerId, summary.siteId].filter(Boolean).join(' · ')}
        </Text>
        {firstCheckInAt !== null ? (
          <Text style={styles.meta} numberOfLines={1}>
            {`In ${formatDayTime(firstCheckInAt, dayStart)} · ${formatDuration(
              totalDurationMs,
            )}`}
          </Text>
        ) : null}
      </View>
      <WorkerStatusBadge status={summary.currentStatus} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.sm + 2,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  copy: {
    flex: 1,
    gap: 2,
  },
  name: {
    ...TYPOGRAPHY.subheading,
  },
  meta: {
    ...TYPOGRAPHY.caption,
    fontVariant: ['tabular-nums'],
  },
  pressed: {
    opacity: 0.6,
  },
});
