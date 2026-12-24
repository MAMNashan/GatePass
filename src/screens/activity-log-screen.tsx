import React from 'react';
import {
  Pressable,
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ActivityDetailSheet } from '../components/activity-detail-sheet';
import { ActivityRow } from '../components/activity-row';
import { ConfirmSheet } from '../components/confirm-sheet';
import { CustomCard } from '../components/custom-card';
import { Icon, IconName } from '../components/icon';
import { LoadingIndicator } from '../components/loading-indicator';
import { ScreenHeader } from '../components/screen-header';
import { StatusBadge } from '../components/status-badge';
import { StatusBanner } from '../components/status-banner';
import {
  COLORS,
  RADIUS,
  SPACING,
  SURFACES,
  TYPOGRAPHY,
} from '../constants/theme';
import {
  ActivityEvacuationItem,
  ActivityFilter,
  useActivityLog,
} from '../hooks/use-activity-log';
import { formatDateTime } from '../utils/date-formatter';

const WORKER_EMPTY_MESSAGE =
  'No attendance history yet. Your check-ins and check-outs will appear here once scanned by a manager.';
const MANAGER_EMPTY_MESSAGE =
  'Scan a valid pass in the Scanner tab. Check-ins and check-outs are saved on this device and stay after the app restarts.';

export function ActivityLogScreen() {
  const {
    role,
    canClearHistory,
    activityLog,
    evacuationItems,
    sections,
    checkedInCount,
    todayCount,
    hasHydrated,
    storageError,
    refreshing,
    handleRefresh,
    filter,
    setFilter,
    checkInCount,
    checkOutCount,
    isClearSheetVisible,
    openClearSheet,
    closeClearSheet,
    confirmClear,
    selectedEntry,
    selectEntry,
    closeEntry,
  } = useActivityLog();

  if (!hasHydrated) {
    return (
      <View style={styles.centered}>
        <LoadingIndicator message="Loading saved attendance history..." />
      </View>
    );
  }

  const isManager = role === 'manager';

  return (
    <SectionList
      sections={sections}
      keyExtractor={item => item.id}
      style={styles.list}
      contentContainerStyle={styles.listContent}
      stickySectionHeadersEnabled={false}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={handleRefresh}
          tintColor={COLORS.primary}
        />
      }
      renderSectionHeader={({ section }) => (
        <Text style={styles.sectionTitle}>{section.title}</Text>
      )}
      renderItem={({ item, index, section }) => (
        <View
          style={[
            styles.rowWrap,
            index === 0 && styles.rowFirst,
            index === section.data.length - 1 && styles.rowLast,
          ]}
        >
          <ActivityRow
            entry={item}
            showDate
            isFirst={index === 0}
            onPress={() => selectEntry(item)}
          />
        </View>
      )}
      ListHeaderComponent={
        <View style={styles.headerBlock}>
          <ScreenHeader
            title="Activity"
            subtitle={
              isManager
                ? 'Site-wide · Saved on this device'
                : 'Your attendance · Saved on this device'
            }
            right={
              canClearHistory && activityLog.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Clear activity log"
                  hitSlop={8}
                  onPress={openClearSheet}
                  style={({ pressed }) => [
                    styles.iconButton,
                    pressed && styles.pressed,
                  ]}
                >
                  <Icon name="trash" size={20} color={COLORS.danger} />
                </Pressable>
              ) : null
            }
          />

          <View style={styles.statsRow}>
            <StatTile
              icon="usersRound"
              label="On site now"
              value={checkedInCount}
              tint={COLORS.success}
              tintBackground={COLORS.successLight}
            />
            <StatTile
              icon="calendarDays"
              label="Today"
              value={todayCount}
              tint={COLORS.primary}
              tintBackground={COLORS.primaryLight}
            />
            <StatTile
              icon="listChecks"
              label="All events"
              value={activityLog.length}
              tint={COLORS.brandNavy}
              tintBackground={COLORS.surfaceAlt}
            />
          </View>

          {activityLog.length > 0 ? (
            <FilterChips
              value={filter}
              onChange={setFilter}
              counts={{
                ALL: activityLog.length,
                CHECK_IN: checkInCount,
                CHECK_OUT: checkOutCount,
              }}
            />
          ) : null}

          {storageError ? (
            <StatusBanner
              variant="error"
              message={`Storage Error: ${storageError}`}
              onRetry={handleRefresh}
            />
          ) : null}
        </View>
      }
      ListEmptyComponent={
        activityLog.length > 0 ? (
          <CustomCard style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>
              {filter === 'CHECK_IN' ? 'No check-ins yet' : 'No check-outs yet'}
            </Text>
            <Text style={styles.emptyText}>
              Try another filter to see the rest of the history.
            </Text>
          </CustomCard>
        ) : (
          <CustomCard style={styles.emptyCard}>
            <View style={styles.emptyIcon}>
              <Icon name="activity" size={28} color={COLORS.primary} />
            </View>
            <Text style={styles.emptyTitle}>No Attendance History Yet</Text>
            <Text style={styles.emptyText}>
              {isManager ? MANAGER_EMPTY_MESSAGE : WORKER_EMPTY_MESSAGE}
            </Text>
          </CustomCard>
        )
      }
      ListFooterComponent={
        <>
          {evacuationItems.length > 0 ? (
            <EvacuationActivitySection
              items={evacuationItems}
              isManager={isManager}
            />
          ) : null}
          <ActivityDetailSheet entry={selectedEntry} onClose={closeEntry} />
          <ConfirmSheet
            visible={isClearSheetVisible}
            icon="trash"
            title="Clear activity log?"
            message="This removes all check-in and check-out history saved on this device. This can’t be undone."
            confirmLabel="Clear all"
            confirmAccessibilityLabel="Confirm clear activity log"
            onConfirm={confirmClear}
            onCancel={closeClearSheet}
            testID="clear-activity-sheet"
          />
        </>
      }
    />
  );
}

interface EvacuationActivitySectionProps {
  items: readonly ActivityEvacuationItem[];
  isManager: boolean;
}

function EvacuationActivitySection({
  items,
  isManager,
}: EvacuationActivitySectionProps) {
  return (
    <View style={styles.evacSection} testID="activity-evacuation-history">
      <Text style={styles.sectionTitle}>Evacuation & QR History</Text>
      <CustomCard style={styles.evacCard}>
        {items.map((item, index) => (
          <View
            key={item.id}
            style={[styles.evacRow, index === 0 && styles.evacFirstRow]}
          >
            <View style={styles.evacHeader}>
              <Text style={styles.evacAlarmId} numberOfLines={1}>
                {item.alarmId}
              </Text>
              <StatusBadge
                label={item.status === 'ACTIVE' ? 'Active' : 'Ended'}
                tone={item.status === 'ACTIVE' ? 'danger' : 'neutral'}
              />
            </View>
            <Text style={styles.evacTimestamp}>
              {`Triggered: ${formatDateTime(item.receivedAt)}`}
            </Text>
            {item.clearedAt !== null ? (
              <Text style={styles.evacTimestamp}>
                {`Ended: ${formatDateTime(item.clearedAt)}`}
              </Text>
            ) : null}
            {isManager ? (
              <Text style={styles.evacMeta}>
                {`${item.siteId} · ${item.safeWorkerCount} marked safe`}
              </Text>
            ) : (
              <>
                {item.safeConfirmedAt !== null ? (
                  <Text style={styles.evacTimestamp}>
                    {`Marked safe: ${formatDateTime(item.safeConfirmedAt)}`}
                  </Text>
                ) : null}
                {item.qrTokenCode !== null ? (
                  <Text style={styles.evacTokenMeta}>
                    {`Evacuation QR: ${item.qrTokenCode} · ${(
                      item.qrTokenStatus ?? 'active'
                    ).toUpperCase()}`}
                    {item.qrTokenConsumedAt !== null
                      ? ` · Scanned ${formatDateTime(item.qrTokenConsumedAt)}`
                      : item.qrTokenIssuedAt !== null
                      ? ` · Issued ${formatDateTime(item.qrTokenIssuedAt)}`
                      : ''}
                  </Text>
                ) : null}
              </>
            )}
          </View>
        ))}
      </CustomCard>
    </View>
  );
}

interface StatTileProps {
  icon: IconName;
  label: string;
  value: number;
  tint: string;
  tintBackground: string;
}

function StatTile({ icon, label, value, tint, tintBackground }: StatTileProps) {
  return (
    <View style={styles.statTile}>
      <View style={[styles.statIcon, { backgroundColor: tintBackground }]}>
        <Icon name={icon} size={16} color={tint} />
      </View>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const FILTERS: Array<{ key: ActivityFilter; label: string }> = [
  { key: 'ALL', label: 'All' },
  { key: 'CHECK_IN', label: 'Check-ins' },
  { key: 'CHECK_OUT', label: 'Check-outs' },
];

interface FilterChipsProps {
  value: ActivityFilter;
  onChange: (filter: ActivityFilter) => void;
  counts: Record<ActivityFilter, number>;
}

/** Segmented control for filtering the log by action. */
function FilterChips({ value, onChange, counts }: FilterChipsProps) {
  return (
    <View accessibilityRole="tablist" style={styles.filterTrack}>
      {FILTERS.map(({ key, label }) => {
        const isActive = key === value;
        return (
          <Pressable
            key={key}
            accessibilityRole="tab"
            accessibilityState={{ selected: isActive }}
            accessibilityLabel={`${label}, ${counts[key]}`}
            onPress={() => onChange(key)}
            style={[styles.filterChip, isActive && styles.filterChipActive]}
          >
            <Text
              style={[styles.filterLabel, isActive && styles.filterLabelActive]}
            >
              {label}
            </Text>
            <Text
              style={[styles.filterCount, isActive && styles.filterCountActive]}
            >
              {counts[key]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  listContent: {
    padding: SPACING.lg,
    paddingBottom: SPACING.xxl,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    backgroundColor: COLORS.background,
  },
  headerBlock: {
    gap: SPACING.lg,
    marginBottom: SPACING.sm,
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.dangerLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
  statsRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  statTile: {
    ...SURFACES.card,
    flex: 1,
    padding: SPACING.md,
    gap: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statIcon: {
    width: 30,
    height: 30,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.xs,
  },
  statValue: {
    ...TYPOGRAPHY.identifier,
    fontSize: 26,
    lineHeight: 32,
    letterSpacing: 0,
  },
  filterTrack: {
    flexDirection: 'row',
    padding: SPACING.xs,
    gap: SPACING.xs,
    borderRadius: RADIUS.md + 2,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  filterChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs + 2,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md - 2,
  },
  filterChipActive: {
    backgroundColor: COLORS.primary,
  },
  filterLabel: {
    ...TYPOGRAPHY.label,
  },
  filterLabelActive: {
    color: COLORS.white,
  },
  filterCount: {
    ...TYPOGRAPHY.caption,
    fontVariant: ['tabular-nums'],
  },
  filterCountActive: {
    color: COLORS.primaryLight,
  },
  statLabel: {
    ...TYPOGRAPHY.caption,
    textAlign: 'center',
  },
  sectionTitle: {
    ...TYPOGRAPHY.overline,
    marginTop: SPACING.lg,
    marginBottom: SPACING.sm,
    marginLeft: SPACING.xs,
  },
  rowWrap: {
    backgroundColor: COLORS.surface,
    paddingHorizontal: SPACING.lg,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: COLORS.border,
  },
  rowFirst: {
    borderTopWidth: 1,
    borderTopLeftRadius: RADIUS.lg,
    borderTopRightRadius: RADIUS.lg,
  },
  rowLast: {
    borderBottomWidth: 1,
    borderBottomLeftRadius: RADIUS.lg,
    borderBottomRightRadius: RADIUS.lg,
  },
  emptyCard: {
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.xl,
    marginTop: SPACING.sm,
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    ...TYPOGRAPHY.heading,
  },
  emptyText: {
    ...TYPOGRAPHY.body,
    textAlign: 'center',
  },
  evacSection: {
    marginTop: SPACING.sm,
  },
  evacCard: {
    gap: SPACING.sm,
  },
  evacRow: {
    gap: 3,
    paddingTop: SPACING.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  evacFirstRow: {
    paddingTop: 0,
    borderTopWidth: 0,
  },
  evacHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  evacAlarmId: {
    ...TYPOGRAPHY.mono,
    fontSize: 12,
    color: COLORS.textPrimary,
    flex: 1,
  },
  evacTimestamp: {
    ...TYPOGRAPHY.caption,
    fontVariant: ['tabular-nums'],
  },
  evacMeta: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
  evacTokenMeta: {
    ...TYPOGRAPHY.mono,
    fontSize: 11,
    color: COLORS.brandNavy,
  },
});
