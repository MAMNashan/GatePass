import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { APP_CONFIG } from '../constants/config';
import {
  CARD_SHADOW,
  COLORS,
  RADIUS,
  SPACING,
  TYPOGRAPHY,
} from '../constants/theme';
import { AttendanceAction } from '../types/gatepass';
import {
  SiteLeadAttendanceStatus,
  SiteLeadSyncStatus,
  SiteLeadWorkerCandidate,
} from '../types/site-lead';
import { formatLocalDateTime, toUtcIsoString } from '../utils/date-time';
import { getInitials } from '../utils/get-initials';
import { AppButton } from './app-button';
import { CustomCard } from './custom-card';
import { Icon } from './icon';

interface SiteLeadWorkerSummaryCardProps {
  worker: SiteLeadWorkerCandidate | null;
  gateId: string;
  syncStatus?: SiteLeadSyncStatus;
  isSubmitting: boolean;
  submittingAction: AttendanceAction | null;
  onCheckIn: () => void;
  onCheckOut: () => void;
  onClear: () => void;
}

export function formatSiteLeadStatusLabel(
  status: SiteLeadAttendanceStatus,
): string {
  if (status === 'IN') {
    return 'Checked In';
  }
  if (status === 'OUT') {
    return 'Checked Out';
  }
  return 'Not Checked In';
}

export function getSiteLeadStatusColor(
  status: SiteLeadAttendanceStatus,
): string {
  if (status === 'IN') {
    return COLORS.successDark;
  }
  if (status === 'OUT') {
    return COLORS.primaryPressed;
  }
  return COLORS.textMuted;
}

export function getSiteLeadStatusBadgeColors(
  status: SiteLeadAttendanceStatus,
): { background: string; border: string; text: string } {
  if (status === 'IN') {
    return {
      background: COLORS.successLight,
      border: COLORS.successBorder,
      text: COLORS.successDark,
    };
  }
  if (status === 'OUT') {
    return {
      background: COLORS.primaryLight,
      border: COLORS.primaryBorder,
      text: COLORS.primaryPressed,
    };
  }
  return {
    background: COLORS.surfaceAlt,
    border: COLORS.border,
    text: COLORS.textSecondary,
  };
}

/**
 * Elevated Worker Summary & Action card displaying profile initials, role,
 * crisp status pill, sync state, 3-column metadata strip, and explicit CTAs.
 */
export function SiteLeadWorkerSummaryCard({
  worker,
  gateId,
  syncStatus = 'SYNCED',
  isSubmitting,
  submittingAction,
  onCheckIn,
  onCheckOut,
  onClear,
}: SiteLeadWorkerSummaryCardProps) {
  const isCheckedIn = worker?.attendanceStatus === 'IN';
  const isCheckedOut = worker?.attendanceStatus === 'OUT';
  const statusColors = worker
    ? getSiteLeadStatusBadgeColors(worker.attendanceStatus)
    : null;
  const isPendingSync = syncStatus === 'QUEUED_OFFLINE';

  return (
    <CustomCard style={styles.card} testID="site-lead-selected-worker">
      <View style={styles.headerRow}>
        <Text style={styles.eyebrow}>WORKER SUMMARY & ACTION</Text>
        {worker ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear selected worker"
            hitSlop={8}
            onPress={onClear}
            style={({ pressed }) => [
              styles.closeIconButton,
              pressed && styles.pressed,
            ]}
          >
            <Icon name="x" size={16} color={COLORS.textSecondary} />
          </Pressable>
        ) : null}
      </View>

      {worker && statusColors ? (
        <View style={styles.body}>
          <View style={styles.identityRow}>
            <View
              style={[styles.avatar, { borderColor: statusColors.border }]}
              accessible={false}
            >
              <Text style={styles.avatarText} allowFontScaling={false}>
                {getInitials(worker.name) || '?'}
              </Text>
            </View>

            <View style={styles.identityText}>
              <Text style={styles.workerName} numberOfLines={2}>
                {worker.name}
              </Text>
              <Text style={styles.workerIds} numberOfLines={1}>
                {worker.workerId} · {worker.badgeId}
              </Text>
              <Text
                style={styles.workerRole}
                testID="site-lead-worker-role"
                numberOfLines={1}
              >
                {worker.role}
              </Text>
            </View>

            <View style={styles.statusColumn}>
              <View
                style={[
                  styles.statusBadge,
                  {
                    backgroundColor: statusColors.background,
                    borderColor: statusColors.border,
                  },
                ]}
              >
                <Text
                  testID="site-lead-worker-status"
                  style={[styles.statusValue, { color: statusColors.text }]}
                >
                  {formatSiteLeadStatusLabel(worker.attendanceStatus)}
                </Text>
              </View>
              <Text
                testID="site-lead-worker-sync-badge"
                style={[
                  styles.syncBadgeText,
                  isPendingSync ? styles.syncPending : styles.syncSynced,
                ]}
              >
                {isPendingSync ? 'Pending sync' : 'Synced'}
              </Text>
            </View>
          </View>

          <View style={styles.metaStrip}>
            <View style={styles.metaCell}>
              <Text style={styles.detailLabel}>Site</Text>
              <Text style={styles.detailValue} numberOfLines={1}>
                {worker.siteId || APP_CONFIG.CURRENT_SITE_ID}
              </Text>
            </View>
            <View style={styles.metaDivider} accessible={false} />
            <View style={styles.metaCell}>
              <Text style={styles.detailLabel}>Gate</Text>
              <Text style={styles.detailValue} numberOfLines={1}>
                {gateId}
              </Text>
            </View>
            <View style={styles.metaDivider} accessible={false} />
            <View style={[styles.metaCell, styles.metaCellWide]}>
              <Text style={styles.detailLabel}>Last Activity</Text>
              <Text
                style={styles.detailValue}
                testID="site-lead-worker-last-timestamp"
                numberOfLines={1}
              >
                {worker.lastEventAt !== null
                  ? formatLocalDateTime(
                      toUtcIsoString(worker.lastEventAt) ?? '',
                    )
                  : 'No activity recorded'}
              </Text>
            </View>
          </View>

          {isCheckedIn || isCheckedOut ? (
            <View style={styles.statusHintRow} testID="site-lead-status-hint">
              <Icon name="info" size={16} color={COLORS.primary} />
              <Text style={styles.statusHintText}>
                {isCheckedIn
                  ? 'Already checked in on site. Tap Check Out to sign out, or Check In to override.'
                  : 'Already checked out. Tap Check In to sign in, or Check Out to override.'}
              </Text>
            </View>
          ) : null}

          <View style={styles.actionRow}>
            <AppButton
              label="Check In"
              accessibilityLabel="Check In"
              icon="checkIn"
              variant={isCheckedIn ? 'outline' : 'primary'}
              size="md"
              disabled={isSubmitting}
              loading={submittingAction === 'CHECK_IN'}
              onPress={onCheckIn}
              style={styles.flexButton}
            />
            <AppButton
              label="Check Out"
              accessibilityLabel="Check Out"
              icon="checkOut"
              variant={isCheckedIn ? 'primary' : 'outline'}
              size="md"
              disabled={isSubmitting}
              loading={submittingAction === 'CHECK_OUT'}
              onPress={onCheckOut}
              style={styles.flexButton}
            />
          </View>
        </View>
      ) : (
        <View style={styles.emptySelection}>
          <View style={styles.emptyIconCircle}>
            <Icon name="user" size={24} color={COLORS.primary} />
          </View>
          <Text style={styles.emptyTitle}>Select or scan a worker</Text>
          <Text style={styles.emptySubtitle}>
            Scan a worker QR pass or badge, enter an ID manually, or search by 2
            or more characters to check a worker in or out.
          </Text>
        </View>
      )}
    </CustomCard>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: SPACING.md,
    borderRadius: RADIUS.xl,
    borderColor: COLORS.border,
    padding: SPACING.lg + 2,
    ...CARD_SHADOW,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  eyebrow: {
    ...TYPOGRAPHY.overline,
    color: COLORS.primary,
    letterSpacing: 1.1,
  },
  closeIconButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    gap: SPACING.md,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
  },
  avatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    borderWidth: 2,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.brandNavy,
  },
  identityText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  workerName: {
    ...TYPOGRAPHY.heading,
    color: COLORS.textPrimary,
  },
  workerIds: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  workerRole: {
    ...TYPOGRAPHY.caption,
    color: COLORS.primary,
    fontWeight: '700',
    marginTop: 2,
  },
  statusColumn: {
    alignItems: 'flex-end',
    gap: 4,
    flexShrink: 0,
  },
  statusBadge: {
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  statusValue: {
    fontSize: 12,
    fontWeight: '700',
  },
  syncBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  syncSynced: {
    color: COLORS.textMuted,
  },
  syncPending: {
    color: COLORS.warning,
  },
  metaStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: SPACING.sm + 2,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: SPACING.sm,
  },
  metaCell: {
    flex: 0.9,
    minWidth: 0,
    gap: 2,
  },
  metaCellWide: {
    flex: 1.4,
  },
  metaDivider: {
    width: 1,
    alignSelf: 'stretch',
    backgroundColor: COLORS.border,
  },
  detailLabel: {
    fontSize: 11,
    color: COLORS.textMuted,
    fontWeight: '600',
  },
  detailValue: {
    fontSize: 13,
    color: COLORS.textPrimary,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  statusHintRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.xs + 2,
    padding: SPACING.sm + 2,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
  },
  statusHintText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    flex: 1,
  },
  actionRow: {
    flexDirection: 'row',
    gap: SPACING.sm + 2,
  },
  flexButton: {
    flex: 1,
  },
  emptySelection: {
    alignItems: 'center',
    paddingVertical: SPACING.xl,
    paddingHorizontal: SPACING.md,
    gap: SPACING.sm,
  },
  emptyIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    ...TYPOGRAPHY.subheading,
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  emptySubtitle: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.72,
  },
});
