import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { APP_CONFIG } from '../constants/config';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { AttendanceAction } from '../types/gatepass';
import {
  SiteLeadAttendanceStatus,
  SiteLeadWorkerCandidate,
} from '../types/site-lead';
import { formatDateTime } from '../utils/date-formatter';
import { AppButton } from './app-button';
import { CustomCard } from './custom-card';
import { Icon } from './icon';

interface SiteLeadWorkerSummaryCardProps {
  worker: SiteLeadWorkerCandidate | null;
  gateId: string;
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
    return COLORS.textSecondary;
  }
  return COLORS.textMuted;
}

/**
 * Displays the matched worker's identity, role, current check-in/out status,
 * last timestamp, status warning hint, and explicit Check-In / Check-Out CTAs.
 */
export function SiteLeadWorkerSummaryCard({
  worker,
  gateId,
  isSubmitting,
  submittingAction,
  onCheckIn,
  onCheckOut,
  onClear,
}: SiteLeadWorkerSummaryCardProps) {
  const isCheckedIn = worker?.attendanceStatus === 'IN';
  const isCheckedOut = worker?.attendanceStatus === 'OUT';

  return (
    <CustomCard style={styles.card} testID="site-lead-selected-worker">
      <View style={styles.headerRow}>
        <Text style={styles.eyebrow}>WORKER SUMMARY & ACTION</Text>
        {worker ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear selected worker"
            onPress={onClear}
            style={({ pressed }) => [
              styles.inlineLink,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.inlineLinkText}>Clear</Text>
          </Pressable>
        ) : null}
      </View>

      {worker ? (
        <View style={styles.body}>
          <View style={styles.identityRow}>
            <View style={styles.identityText}>
              <Text style={styles.workerName}>{worker.name}</Text>
              <Text style={styles.workerIds}>
                {worker.workerId} · {worker.badgeId}
              </Text>
              <Text style={styles.workerRole} testID="site-lead-worker-role">
                {worker.role}
              </Text>
            </View>
            <View style={styles.statusColumn}>
              <Text style={styles.detailLabel}>Status</Text>
              <Text
                testID="site-lead-worker-status"
                style={[
                  styles.statusValue,
                  { color: getSiteLeadStatusColor(worker.attendanceStatus) },
                ]}
              >
                {formatSiteLeadStatusLabel(worker.attendanceStatus)}
              </Text>
            </View>
          </View>

          <View style={styles.detailGrid}>
            <View style={styles.detailCell}>
              <Text style={styles.detailLabel}>Site</Text>
              <Text style={styles.detailValue}>
                {worker.siteId || APP_CONFIG.CURRENT_SITE_ID}
              </Text>
            </View>
            <View style={styles.detailCell}>
              <Text style={styles.detailLabel}>Gate</Text>
              <Text style={styles.detailValue}>{gateId}</Text>
            </View>
            <View style={styles.detailCell}>
              <Text style={styles.detailLabel}>Last Activity</Text>
              <Text
                style={styles.detailValue}
                testID="site-lead-worker-last-timestamp"
              >
                {worker.lastEventAt !== null
                  ? formatDateTime(worker.lastEventAt)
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
          <Icon name="user" size={26} color={COLORS.textMuted} />
          <Text style={styles.emptyTitle}>Select or scan a worker</Text>
          <Text style={styles.emptySubtitle}>
            Scan a worker QR pass or badge, enter an ID manually, or pick a
            worker from search to check them in or out.
          </Text>
        </View>
      )}
    </CustomCard>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: SPACING.md,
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
  inlineLink: {
    paddingHorizontal: SPACING.xs,
    paddingVertical: SPACING.xs,
  },
  inlineLinkText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.primary,
    fontWeight: '700',
  },
  body: {
    gap: SPACING.md,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: SPACING.md,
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
  },
  workerRole: {
    ...TYPOGRAPHY.caption,
    color: COLORS.primary,
    fontWeight: '700',
    marginTop: 2,
  },
  statusColumn: {
    alignItems: 'flex-end',
    gap: 2,
  },
  statusValue: {
    ...TYPOGRAPHY.subheading,
    fontWeight: '800',
  },
  detailGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
    paddingVertical: SPACING.sm,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
  },
  detailCell: {
    minWidth: 96,
    flex: 1,
    gap: 2,
  },
  detailLabel: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textMuted,
  },
  detailValue: {
    ...TYPOGRAPHY.label,
    color: COLORS.textPrimary,
    fontWeight: '700',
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
    gap: SPACING.sm,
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
    opacity: 0.78,
  },
});
