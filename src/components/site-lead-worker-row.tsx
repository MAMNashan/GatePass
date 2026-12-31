import React, { memo, useCallback } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { SiteLeadWorkerCandidate } from '../types/site-lead';
import { getInitials } from '../utils/get-initials';
import { Icon } from './icon';
import {
  formatSiteLeadStatusLabel,
  getSiteLeadStatusBadgeColors,
} from './site-lead-worker-summary-card';

export const SITE_LEAD_WORKER_ROW_HEIGHT = 74;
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

function SiteLeadWorkerRowSeparatorBase() {
  return <View style={styles.separator} />;
}

/** Constant-height separator matching `SITE_LEAD_WORKER_ROW_GAP`. */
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
    prev.worker.siteId === next.worker.siteId &&
    prev.worker.attendanceStatus === next.worker.attendanceStatus &&
    prev.worker.lastEventAt === next.worker.lastEventAt
  );
}

/**
 * Memoized fixed-height worker directory row tuned for 1,000+ Site Lead records.
 * Left-aligned initials avatar, clean identity hierarchy, and crisp status pill.
 */
function SiteLeadWorkerRowBase({
  worker,
  isSelected,
  onSelect,
}: SiteLeadWorkerRowProps) {
  const statusLabel = formatSiteLeadStatusLabel(worker.attendanceStatus);
  const statusColors = getSiteLeadStatusBadgeColors(worker.attendanceStatus);
  const initials = getInitials(worker.name) || '?';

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
      <View
        style={[styles.avatar, { borderColor: statusColors.border }]}
        accessible={false}
      >
        <Text style={styles.avatarText} allowFontScaling={false}>
          {initials}
        </Text>
      </View>

      <View style={styles.info}>
        <Text style={styles.name} numberOfLines={1}>
          {worker.name}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {worker.workerId} · {worker.siteId} · {worker.role}
        </Text>
      </View>

      <View style={styles.right}>
        <View
          style={[
            styles.statusPill,
            {
              backgroundColor: statusColors.background,
              borderColor: statusColors.border,
            },
          ]}
        >
          <Text style={[styles.statusText, { color: statusColors.text }]}>
            {statusLabel}
          </Text>
        </View>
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
    gap: SPACING.md,
    paddingHorizontal: SPACING.md + 2,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  rowSelected: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primaryLight,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1.5,
    backgroundColor: COLORS.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.brandNavy,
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
    gap: SPACING.xs + 2,
    flexShrink: 0,
  },
  statusPill: {
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  separator: {
    height: SITE_LEAD_WORKER_ROW_GAP,
  },
  pressed: {
    opacity: 0.78,
  },
});
