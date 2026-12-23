import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { EvacuationAuditSummary } from '../api/services/evacuation-qr-service';
import { COLORS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { formatDateTime } from '../utils/date-formatter';
import { CustomCard } from './custom-card';
import { StatusBadge } from './status-badge';

interface EvacuationHistorySummaryCardProps {
  summaries: readonly EvacuationAuditSummary[];
}

/**
 * Concise read-only audit summary of past and active evacuations alongside
 * their isolated Evacuation QR token statuses (ACTIVE / CONSUMED / REVOKED).
 */
export function EvacuationHistorySummaryCard({
  summaries,
}: EvacuationHistorySummaryCardProps) {
  return (
    <CustomCard style={styles.card} testID="evacuation-history-summary">
      <View style={styles.header}>
        <Text style={styles.title}>Evacuation token history</Text>
        <StatusBadge
          label={`${summaries.length} events`}
          tone={summaries.length > 0 ? 'info' : 'neutral'}
        />
      </View>

      {summaries.length === 0 ? (
        <Text style={styles.emptyText}>
          No evacuation history recorded in local database yet.
        </Text>
      ) : (
        summaries.map((item, index) => (
          <View
            key={item.alarmId}
            style={[styles.row, index === 0 && styles.firstRow]}
          >
            <View style={styles.rowTop}>
              <Text style={styles.alarmId} numberOfLines={1}>
                {item.alarmId}
              </Text>
              <StatusBadge
                label={item.status === 'ACTIVE' ? 'Active' : 'Ended'}
                tone={item.status === 'ACTIVE' ? 'danger' : 'neutral'}
              />
            </View>
            <Text style={styles.meta}>
              {`${formatDateTime(item.receivedAt)} · ${
                item.safeWorkerCount
              } marked safe`}
            </Text>
            <Text style={styles.tokenStats}>
              {`QR tokens (${item.tokenCounts.total}): ${item.tokenCounts.consumed} consumed · ${item.tokenCounts.revoked} revoked · ${item.tokenCounts.active} active`}
            </Text>
          </View>
        ))
      )}
    </CustomCard>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: SPACING.sm,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  title: {
    ...TYPOGRAPHY.heading,
    fontSize: 16,
  },
  emptyText: {
    ...TYPOGRAPHY.body,
    fontSize: 13,
    lineHeight: 19,
  },
  row: {
    gap: 3,
    paddingTop: SPACING.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  firstRow: {
    borderTopWidth: 0,
    paddingTop: 0,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  alarmId: {
    ...TYPOGRAPHY.mono,
    fontSize: 12,
    color: COLORS.textPrimary,
    flex: 1,
  },
  meta: {
    ...TYPOGRAPHY.caption,
  },
  tokenStats: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
});
