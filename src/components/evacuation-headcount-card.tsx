import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { WorkerAttendanceSummary } from '../utils/attendance-summary';
import { EvacuationHeadcount } from '../utils/evacuation-headcount';
import { CustomCard } from './custom-card';
import { MarkSafeAction } from './mark-safe-action';
import { WorkerAvatar } from './worker-avatar';

const MAX_ROWS = 20;

interface EvacuationHeadcountCardProps {
  headcount: EvacuationHeadcount;
  onMarkSafe: (worker: WorkerAttendanceSummary) => void;
}

/** Who is still unaccounted for during an evacuation. */
export function EvacuationHeadcountCard({
  headcount: { onSite, remainingCount, safeCount },
  onMarkSafe,
}: EvacuationHeadcountCardProps) {
  const hiddenCount = onSite.length - MAX_ROWS;

  return (
    <CustomCard style={styles.card} testID="evacuation-headcount">
      <Text accessibilityRole="header" style={styles.title}>
        Site headcount
      </Text>
      <View style={styles.counts}>
        <Count
          label="Remaining on site"
          value={remainingCount}
          color={remainingCount > 0 ? COLORS.dangerDark : COLORS.successDark}
        />
        <Count
          label="Marked safe"
          value={safeCount}
          color={COLORS.successDark}
        />
      </View>

      {remainingCount === 0 ? (
        <Text style={styles.note}>
          {onSite.length > 0
            ? 'Everyone checked in on site is marked safe.'
            : 'Nobody is checked in on site.'}
        </Text>
      ) : null}
      <View>
        {onSite.slice(0, MAX_ROWS).map(({ worker, isSafe }, index) => (
          <View
            key={worker.workerId}
            style={[styles.row, index > 0 && styles.divider]}
          >
            <WorkerAvatar
              name={worker.workerName}
              indicator={isSafe ? 'SAFE' : 'on_site'}
            />
            <View style={styles.copy}>
              <Text style={styles.name} numberOfLines={1}>
                {worker.workerName}
              </Text>
              <Text style={styles.meta}>{worker.workerId}</Text>
            </View>
            <MarkSafeAction
              workerName={worker.workerName}
              isSafe={isSafe}
              onPress={() => onMarkSafe(worker)}
            />
          </View>
        ))}
      </View>
      {hiddenCount > 0 ? (
        <Text style={styles.note}>
          {`And ${hiddenCount} more. Use Manual mark safe to find them.`}
        </Text>
      ) : null}
    </CustomCard>
  );
}

function Count({
  label,
  value,
  color,
}: {
  label: string;
  value: number;
  color: string;
}) {
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${value}`}
      style={styles.count}
    >
      <Text style={[styles.countValue, { color }]}>{value}</Text>
      <Text style={styles.meta}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: SPACING.md,
  },
  title: {
    ...TYPOGRAPHY.heading,
    fontSize: 16,
  },
  counts: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  count: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: SPACING.sm + 2,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceAlt,
  },
  countValue: {
    fontSize: 26,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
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
  },
  note: {
    ...TYPOGRAPHY.caption,
  },
});
