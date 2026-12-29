import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { VisitorCheckIn, VisitorProfile } from '../types/visitor';
import { formatDateTime } from '../utils/date-formatter';

export interface VisitorInfoRow {
  label: string;
  value: string;
}

export function getProfileRows(profile: VisitorProfile): VisitorInfoRow[] {
  return [
    { label: 'Name', value: profile.fullName },
    { label: 'Company', value: profile.company },
    { label: 'Email', value: profile.email ?? 'Not provided' },
    {
      label: 'Last visit',
      value: profile.lastVisitAt
        ? formatDateTime(profile.lastVisitAt)
        : 'First visit',
    },
  ];
}

export function formatVisitType(
  visit: Pick<VisitorCheckIn, 'visitType' | 'groupSize'>,
): string {
  return visit.visitType === 'group'
    ? `Group of ${visit.groupSize}`
    : 'Individual';
}

/** Label and value pairs for summaries and digital badges. */
export function VisitorInfoRows({ rows }: { rows: VisitorInfoRow[] }) {
  return (
    <View>
      {rows.map(({ label, value }, index) => (
        <View
          key={label}
          accessible
          accessibilityLabel={`${label}: ${value}`}
          style={[styles.row, index > 0 && styles.divider]}
        >
          <Text style={styles.label}>{label}</Text>
          <Text style={styles.value}>{value}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: SPACING.lg,
    paddingVertical: SPACING.md,
  },
  divider: {
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  label: {
    ...TYPOGRAPHY.body,
    color: COLORS.textMuted,
  },
  value: {
    ...TYPOGRAPHY.subheading,
    lineHeight: 22,
    flexShrink: 1,
    textAlign: 'right',
  },
});
