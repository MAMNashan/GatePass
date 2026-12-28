import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SPACING, TYPOGRAPHY } from '../constants/theme';
import { WorkerAttendanceSummary } from '../utils/attendance-summary';
import { AttendanceMetrics } from './attendance-metrics';
import { CustomCard } from './custom-card';
import { WorkerStatusBadge } from './worker-status-badge';

/** The signed-in worker's own day at a glance. */
export function ShiftSummaryCard({
  summary,
}: {
  summary: WorkerAttendanceSummary;
}) {
  return (
    <CustomCard style={styles.card} testID="shift-summary-card">
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>
          Today’s shift
        </Text>
        <WorkerStatusBadge status={summary.currentStatus} />
      </View>
      <AttendanceMetrics summary={summary} />
    </CustomCard>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: SPACING.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  title: {
    ...TYPOGRAPHY.heading,
  },
});
