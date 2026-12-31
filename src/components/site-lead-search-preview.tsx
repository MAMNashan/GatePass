import React, { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  CARD_SHADOW,
  COLORS,
  RADIUS,
  SPACING,
  TYPOGRAPHY,
} from '../constants/theme';
import { SiteLeadWorkerCandidate } from '../types/site-lead';
import { getInitials } from '../utils/get-initials';
import {
  formatSiteLeadStatusLabel,
  getSiteLeadStatusBadgeColors,
} from './site-lead-worker-summary-card';

interface SiteLeadSearchPreviewProps {
  matches: readonly SiteLeadWorkerCandidate[];
  selectedWorkerId: string | null;
  onSelect: (worker: SiteLeadWorkerCandidate) => void;
}

function SiteLeadSearchPreviewBase({
  matches,
  selectedWorkerId,
  onSelect,
}: SiteLeadSearchPreviewProps) {
  if (matches.length === 0) {
    return null;
  }

  return (
    <View style={styles.container} testID="site-lead-search-preview">
      <View style={styles.header}>
        <Text style={styles.eyebrow}>MATCHING WORKERS ({matches.length})</Text>
      </View>
      {matches.map((worker, index) => {
        const isSelected = worker.workerId === selectedWorkerId;
        const statusLabel = formatSiteLeadStatusLabel(worker.attendanceStatus);
        const statusColors = getSiteLeadStatusBadgeColors(
          worker.attendanceStatus,
        );

        return (
          <Pressable
            key={worker.workerId}
            accessibilityRole="button"
            accessibilityState={{ selected: isSelected }}
            accessibilityLabel={`Quick pick ${worker.name}, ${worker.workerId}, ${worker.role}, ${statusLabel}`}
            onPress={() => onSelect(worker)}
            style={({ pressed }) => [
              styles.row,
              index > 0 && styles.rowDivider,
              isSelected && styles.rowSelected,
              pressed && styles.pressed,
            ]}
          >
            <View
              style={[styles.avatar, { borderColor: statusColors.border }]}
              accessible={false}
            >
              <Text style={styles.avatarText} allowFontScaling={false}>
                {getInitials(worker.name) || '?'}
              </Text>
            </View>
            <View style={styles.info}>
              <Text style={styles.name} numberOfLines={1}>
                {worker.name}
              </Text>
              <Text style={styles.meta} numberOfLines={1}>
                {worker.workerId} · {worker.role} · {worker.siteId}
              </Text>
            </View>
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
          </Pressable>
        );
      })}
    </View>
  );
}

/** Elevated 2+ character instant search dropdown popover for Site Lead Mode. */
export const SiteLeadSearchPreview = memo(SiteLeadSearchPreviewBase);

const styles = StyleSheet.create({
  container: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    backgroundColor: COLORS.surface,
    overflow: 'hidden',
    ...CARD_SHADOW,
  },
  header: {
    backgroundColor: COLORS.surfaceAlt,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 3,
  },
  eyebrow: {
    ...TYPOGRAPHY.overline,
    fontSize: 10,
    color: COLORS.primary,
    letterSpacing: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 4,
    backgroundColor: COLORS.surface,
  },
  rowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  rowSelected: {
    backgroundColor: COLORS.primaryLight,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1.5,
    backgroundColor: COLORS.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 12,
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
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  meta: {
    ...TYPOGRAPHY.caption,
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  statusPill: {
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    flexShrink: 0,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.78,
  },
});
