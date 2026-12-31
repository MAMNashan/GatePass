import React, { memo, useCallback } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { SiteLeadWorkerCandidate } from '../types/site-lead';
import { Icon } from './icon';
import {
  formatSiteLeadStatusLabel,
  getSiteLeadStatusColor,
} from './site-lead-worker-summary-card';

export const SITE_LEAD_WORKER_ROW_HEIGHT = 68;
export const SITE_LEAD_WORKER_ROW_GAP = 8;
export const SITE_LEAD_WORKER_ROW_STRIDE =
  SITE_LEAD_WORKER_ROW_HEIGHT + SITE_LEAD_WORKER_ROW_GAP;

export interface SiteLeadWorkerRowProps {
  worker: SiteLeadWorkerCandidate;
  isSelected: boolean;
  onSelect: (worker: SiteLeadWorkerCandidate) => void;
}

/** Fixed-height item layout helper for zero-measurement FlatList virtualization. */
export function getSiteLeadWorkerItemLayout(
  _data: ArrayLike<SiteLeadWorkerCandidate> | null | undefined,
  index: number,
): { length: number; offset: number; index: number } {
  return {
    length: SITE_LEAD_WORKER_ROW_HEIGHT,
    offset: SITE_LEAD_WORKER_ROW_STRIDE * index,
    index,
  };
}

/** Constant-height separator matching `SITE_LEAD_WORKER_ROW_GAP`. */
function SiteLeadWorkerRowSeparatorBase() {
  return <View style={styles.separator} />;
}

export const SiteLeadWorkerRowSeparator = memo(SiteLeadWorkerRowSeparatorBase);

function areRowPropsEqual(
  prev: Readonly<SiteLeadWorkerRowProps>,
  next: Readonly<SiteLeadWorkerRowProps>,
): boolean {
  return (
    prev.isSelected === next.isSelected &&
    prev.onSelect === next.onSelect &&
    prev.worker.workerId === next.worker.workerId &&
    prev.worker.name === next.worker.name &&
    prev.worker.badgeId === next.worker.badgeId &&
    prev.worker.role === next.worker.role &&
    prev.worker.attendanceStatus === next.worker.attendanceStatus &&
    prev.worker.lastEventAt === next.worker.lastEventAt
  );
}

/**
 * Memoized fixed-height worker list row tuned for 1,000+ Site Lead records.
 * Re-renders only when selection state or this worker's fields change.
 */
function SiteLeadWorkerRowBase({
  worker,
  isSelected,
  onSelect,
}: SiteLeadWorkerRowProps) {
  const statusLabel = formatSiteLeadStatusLabel(worker.attendanceStatus);
  const statusColor = getSiteLeadStatusColor(worker.attendanceStatus);

  const handlePress = useCallback(() => {
    onSelect(worker);
  }, [onSelect, worker]);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: isSelected }}
      accessibilityLabel={`Select ${worker.name}, ${worker.workerId}, ${worker.role}, status ${statusLabel}`}
      onPress={handlePress}
      style={({ pressed }) => [
        styles.row,
        isSelected && styles.rowSelected,
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.info}>
        <Text style={styles.name} numberOfLines={1}>
          {worker.name}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {worker.workerId} · {worker.badgeId} · {worker.role}
        </Text>
      </View>
      <View style={styles.right}>
        <Text style={[styles.statusText, { color: statusColor }]}>
          {statusLabel}
        </Text>
        <Icon name="chevronRight" size={16} color={COLORS.textMuted} />
      </View>
    </Pressable>
  );
}

export const SiteLeadWorkerRow = memo(SiteLeadWorkerRowBase, areRowPropsEqual);

const styles = StyleSheet.create({
  row: {
    height: SITE_LEAD_WORKER_ROW_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  rowSelected: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primaryLight,
  },
  info: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  name: {
    ...TYPOGRAPHY.subheading,
    color: COLORS.textPrimary,
  },
  meta: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
  right: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  statusText: {
    ...TYPOGRAPHY.label,
    fontWeight: '700',
  },
  separator: {
    height: SITE_LEAD_WORKER_ROW_GAP,
  },
  pressed: {
    opacity: 0.78,
  },
});
