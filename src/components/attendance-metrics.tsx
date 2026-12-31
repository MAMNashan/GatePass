import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { WorkerAttendanceSummary } from '../utils/attendance-summary';
import { formatDuration } from '../utils/date-formatter';
import {
  formatLocalDateTime,
  formatLocalTime,
  toUtcIsoString,
} from '../utils/date-time';

/** Adds the date when a time falls before the summarized day (overnight). */
export function formatDayTime(
  timestamp: number,
  dayStart: number,
  timeZone?: string,
): string {
  const iso = toUtcIsoString(timestamp) ?? '';
  return timestamp < dayStart
    ? formatLocalDateTime(iso, timeZone)
    : formatLocalTime(iso, timeZone);
}

/** Check-in, check-out, trips and hours for one worker's day. */
export function AttendanceMetrics({
  summary,
}: {
  summary: WorkerAttendanceSummary;
}) {
  const { currentStatus, dayStart, firstCheckInAt, lastCheckOutAt, sessions } =
    summary;
  const isOnSite = currentStatus === 'on_site';
  // The check-in can be missing if it was trimmed from the saved log.
  const isDurationKnown = !isOnSite || sessions.some(item => item.isActive);

  const metrics = [
    {
      label: 'First check-in',
      value:
        firstCheckInAt !== null ? formatDayTime(firstCheckInAt, dayStart) : '—',
    },
    {
      label: 'Last check-out',
      value:
        lastCheckOutAt !== null
          ? formatDayTime(lastCheckOutAt, dayStart)
          : isOnSite
          ? 'Still on site'
          : '—',
    },
    { label: 'Trips out', value: String(summary.tripCount) },
    {
      label: 'Total hours on site',
      value: isDurationKnown ? formatDuration(summary.totalDurationMs) : '—',
    },
  ];

  return (
    <View style={styles.grid}>
      {metrics.map(({ label, value }) => (
        <View
          key={label}
          accessible
          accessibilityLabel={`${label}: ${value === '—' ? 'none' : value}`}
          style={styles.metric}
        >
          <Text style={styles.label}>{label}</Text>
          <Text style={styles.value}>{value}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  metric: {
    flexGrow: 1,
    flexBasis: '45%',
    gap: 2,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  label: {
    ...TYPOGRAPHY.caption,
  },
  value: {
    ...TYPOGRAPHY.subheading,
    fontVariant: ['tabular-nums'],
  },
});
