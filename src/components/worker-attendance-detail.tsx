import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import {
  AttendanceSession,
  WorkerAttendanceSummary,
} from '../utils/attendance-summary';
import { formatDuration } from '../utils/date-formatter';
import { AttendanceMetrics, formatDayTime } from './attendance-metrics';
import { Icon, IconName } from './icon';
import { WorkerAvatar } from './worker-avatar';
import { WorkerStatusBadge } from './worker-status-badge';

/** Sheet content: one worker's metrics and check-in/out timeline for today. */
export function WorkerAttendanceDetail({
  summary,
}: {
  summary: WorkerAttendanceSummary;
}) {
  return (
    <>
      <View style={styles.header}>
        <WorkerAvatar
          name={summary.workerName}
          indicator={summary.currentStatus}
          size={60}
        />
        <View style={styles.identity}>
          <Text accessibilityRole="header" style={styles.name}>
            {summary.workerName}
          </Text>
          <Text style={styles.meta}>
            {[summary.workerId, summary.siteId].filter(Boolean).join(' · ')}
          </Text>
        </View>
        <WorkerStatusBadge status={summary.currentStatus} />
      </View>

      <AttendanceMetrics summary={summary} />

      <Text style={styles.timelineTitle}>Today’s timeline</Text>
      {summary.sessions.length > 0 ? (
        <ScrollView style={styles.timeline} testID="attendance-timeline">
          {summary.sessions.map(session => (
            <SessionRow
              key={session.id}
              session={session}
              dayStart={summary.dayStart}
            />
          ))}
        </ScrollView>
      ) : (
        <Text style={styles.meta}>No check-ins or check-outs today.</Text>
      )}
    </>
  );
}

function SessionRow({
  session,
  dayStart,
}: {
  session: AttendanceSession;
  dayStart: number;
}) {
  const { checkInAt, checkOutAt, isActive, durationMs } = session;
  const hasDuration = isActive || (checkInAt !== null && checkOutAt !== null);

  return (
    <View style={styles.session}>
      <TimelineEvent
        icon="checkIn"
        tint={COLORS.success}
        label={checkInAt !== null ? 'Checked in' : 'Check-in not recorded'}
        time={checkInAt !== null ? formatDayTime(checkInAt, dayStart) : null}
      />
      <TimelineEvent
        icon="checkOut"
        tint={isActive ? COLORS.textMuted : COLORS.primary}
        label={
          checkOutAt !== null
            ? 'Checked out'
            : isActive
            ? 'Still on site'
            : 'Check-out not recorded'
        }
        time={checkOutAt !== null ? formatDayTime(checkOutAt, dayStart) : null}
      />
      {hasDuration ? (
        <Text style={styles.duration}>
          {`${formatDuration(durationMs)} on site`}
        </Text>
      ) : null}
    </View>
  );
}

interface TimelineEventProps {
  icon: IconName;
  tint: string;
  label: string;
  time: string | null;
}

function TimelineEvent({ icon, tint, label, time }: TimelineEventProps) {
  return (
    <View style={styles.event}>
      <Icon name={icon} size={16} color={tint} />
      <Text style={styles.eventLabel}>{label}</Text>
      {time ? <Text style={styles.eventTime}>{time}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  identity: {
    flex: 1,
    gap: 2,
  },
  name: {
    ...TYPOGRAPHY.heading,
  },
  meta: {
    ...TYPOGRAPHY.caption,
  },
  timelineTitle: {
    ...TYPOGRAPHY.overline,
  },
  timeline: {
    maxHeight: 240,
    flexGrow: 0,
  },
  session: {
    gap: SPACING.xs + 2,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  event: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  eventLabel: {
    ...TYPOGRAPHY.label,
    flex: 1,
  },
  eventTime: {
    ...TYPOGRAPHY.label,
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  duration: {
    ...TYPOGRAPHY.caption,
    // Lines up with the labels, past the icon.
    marginLeft: 16 + SPACING.sm,
    fontVariant: ['tabular-nums'],
  },
});
