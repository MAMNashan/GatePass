import React from 'react';
import {
  Pressable,
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { resolveActivitySyncStatus } from '../api/services/activity-log-service';
import { ActivityDetailSheet } from '../components/activity-detail-sheet';
import { ActivityFilterChips } from '../components/activity-filter-chips';
import { ActivityRow } from '../components/activity-row';
import { AppButton } from '../components/app-button';
import { ConfirmSheet } from '../components/confirm-sheet';
import { CustomCard } from '../components/custom-card';
import { Icon, IconName } from '../components/icon';
import { LoadingIndicator } from '../components/loading-indicator';
import { ManagerActivityControls } from '../components/manager-activity-controls';
import { NotificationBellButton } from '../components/notification-bell-button';
import { ScreenHeader } from '../components/screen-header';
import { SegmentedTabs } from '../components/segmented-tabs';
import { ShiftSummaryCard } from '../components/shift-summary-card';
import { StatusBadge } from '../components/status-badge';
import { StatusBanner } from '../components/status-banner';
import { WorkerAttendanceRow } from '../components/worker-attendance-row';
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
  ManagerView,
  useActivityLog,
} from '../hooks/use-activity-log';
import { useTabletLayout } from '../hooks/use-tablet-layout';
import { ActivityLogEntry } from '../types/gatepass';
import { WorkerAttendanceSummary } from '../utils/attendance-summary';
import { formatLocalDateTime, toUtcIsoString } from '../utils/date-time';

const WORKER_EMPTY_MESSAGE =
  'No attendance history yet. Your check-ins and check-outs will appear here once scanned by a manager.';
const MANAGER_EMPTY_MESSAGE =
  'Scan a valid pass in the Scanner tab. Check-ins and check-outs are saved on this device and stay after the app restarts.';

const WORKER_LIST_TITLES: Record<Exclude<ManagerView, 'events'>, string> = {
  all: 'All workers',
  on_site: 'On site now',
  checked_out: 'Checked out today',
  not_arrived: 'Not arrived today',
  today: 'Checked in today',
};

type ActivityListItem = ActivityLogEntry | WorkerAttendanceSummary;

interface ActivityListSection {
  title: string;
  data: ActivityListItem[];
}

function isActivityEntry(item: ActivityListItem): item is ActivityLogEntry {
  return 'action' in item;
}

interface ActivityLogScreenProps {
  onOpenNotifications?: () => void;
  unreadNotificationCount?: number;
}

const EMPTY_PENDING_IDS: ReadonlySet<string> = new Set();

export function ActivityLogScreen({
  onOpenNotifications,
  unreadNotificationCount = 0,
}: ActivityLogScreenProps = {}) {
  const { isTablet, maxContentWidth } = useTabletLayout();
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
    siteFilter = 'ALL',
    setSiteFilter,
    dateRangeFilter = 'ALL',
    setDateRangeFilter,
    availableSites = [],
    hasActiveFilters = false,
    resetFilters,
    pendingEntryIds = EMPTY_PENDING_IDS,
    checkInCount,
    checkOutCount,
    isClearSheetVisible,
    openClearSheet,
    closeClearSheet,
    confirmClear,
    selectedEntry,
    selectEntry,
    closeDetails,
    managerView,
    setManagerView,
    openDrillDown,
    searchQuery,
    setSearchQuery,
    searchSuggestions,
    workerList,
    workerCounts,
    todayMovement,
    shiftSummary,
    selectedWorker,
    selectWorker,
  } = useActivityLog();

  if (!hasHydrated) {
    return (
      <View style={styles.centered}>
        <LoadingIndicator message="Loading saved attendance history..." />
      </View>
    );
  }

  const isManager = role === 'manager';
  const filterCounts: Record<ActivityFilter, number> = {
    ALL: checkInCount + checkOutCount,
    CHECK_IN: checkInCount,
    CHECK_OUT: checkOutCount,
  };
  const isEventFeed = managerView === 'events';
  const isSearching = isManager && searchQuery.trim().length > 0;
  const listSections: ActivityListSection[] = isEventFeed
    ? sections
    : workerList.length > 0
    ? [{ title: WORKER_LIST_TITLES[managerView], data: workerList }]
    : [];

  const hasDateOrSiteFilter = dateRangeFilter !== 'ALL' || siteFilter !== 'ALL';

  return (
    <SectionList
      testID="activity-section-list"
      sections={listSections}
      keyExtractor={item => (isActivityEntry(item) ? item.id : item.workerId)}
      keyboardShouldPersistTaps="handled"
      style={styles.list}
      contentContainerStyle={[
        styles.listContent,
        isTablet && styles.listContentTablet,
        isTablet && { maxWidth: maxContentWidth },
      ]}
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
          {isActivityEntry(item) ? (
            <ActivityRow
              entry={item}
              showDate
              showAvatar={isManager}
              syncStatus={resolveActivitySyncStatus(item.id, pendingEntryIds)}
              isFirst={index === 0}
              onPress={() => selectEntry(item)}
            />
          ) : (
            <WorkerAttendanceRow
              summary={item}
              isFirst={index === 0}
              onPress={() => selectWorker(item.workerId)}
            />
          )}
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
              onOpenNotifications ||
              (canClearHistory && activityLog.length > 0) ? (
                <View style={styles.headerActions}>
                  {onOpenNotifications ? (
                    <NotificationBellButton
                      unreadCount={unreadNotificationCount}
                      onPress={onOpenNotifications}
                    />
                  ) : null}
                  {canClearHistory && activityLog.length > 0 ? (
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
                  ) : null}
                </View>
              ) : null
            }
          />

          {shiftSummary ? <ShiftSummaryCard summary={shiftSummary} /> : null}

          <View style={styles.statsRow}>
            <StatTile
              icon="usersRound"
              label="On site now"
              value={checkedInCount}
              tint={COLORS.success}
              tintBackground={COLORS.successLight}
              isSelected={isManager && managerView === 'on_site'}
              onPress={isManager ? () => openDrillDown('on_site') : undefined}
            />
            <StatTile
              icon="calendarDays"
              label="Today"
              value={todayCount}
              tint={COLORS.primary}
              tintBackground={COLORS.primaryLight}
              isSelected={isManager && managerView === 'today'}
              onPress={isManager ? () => openDrillDown('today') : undefined}
            />
            <StatTile
              icon="listChecks"
              label="All events"
              value={activityLog.length}
              tint={COLORS.brandNavy}
              tintBackground={COLORS.surfaceAlt}
              isSelected={isManager && isEventFeed}
              onPress={isManager ? () => openDrillDown('events') : undefined}
            />
          </View>

          {isManager ? (
            <ManagerActivityControls
              searchQuery={searchQuery}
              onSearch={setSearchQuery}
              view={managerView}
              onSelectView={setManagerView}
              counts={workerCounts}
              movement={todayMovement}
              suggestions={searchSuggestions}
              onSelectWorker={selectWorker}
            />
          ) : null}

          {isEventFeed && activityLog.length > 0 ? (
            <>
              <SegmentedTabs
                tabs={FILTERS.map(tab => ({
                  ...tab,
                  count: filterCounts[tab.key],
                }))}
                value={filter}
                onChange={setFilter}
              />
              <ActivityFilterChips
                dateRange={dateRangeFilter}
                onSelectDateRange={setDateRangeFilter}
                siteFilter={siteFilter}
                availableSites={availableSites}
                onSelectSite={setSiteFilter}
                hasActiveFilters={hasActiveFilters}
                onResetFilters={resetFilters}
              />
            </>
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
        isSearching || !isEventFeed || activityLog.length > 0 ? (
          <CustomCard style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>
              {isSearching
                ? 'No matches'
                : !isEventFeed
                ? 'No workers to show'
                : hasDateOrSiteFilter
                ? 'No events match your filters'
                : filter === 'CHECK_IN'
                ? 'No check-ins yet'
                : 'No check-outs yet'}
            </Text>
            <Text style={styles.emptyText}>
              {isSearching
                ? searchSuggestions.length > 0
                  ? 'Nothing in this list matches. Pick a worker suggested above, or change the filter.'
                  : 'Try another name, worker ID or site.'
                : isEventFeed
                ? 'Try another filter to see the rest of the history.'
                : 'No workers have this status right now.'}
            </Text>
            {isSearching ? (
              <AppButton
                label="Clear search"
                variant="outline"
                size="sm"
                icon="x"
                onPress={() => setSearchQuery('')}
              />
            ) : hasDateOrSiteFilter ? (
              <AppButton
                label="Reset filters"
                variant="outline"
                size="sm"
                icon="x"
                onPress={resetFilters}
              />
            ) : null}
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
          <ActivityDetailSheet
            entry={selectedEntry}
            worker={selectedWorker}
            onViewWorker={isManager ? selectWorker : undefined}
            onClose={closeDetails}
          />
          <ConfirmSheet
            visible={isClearSheetVisible}
            icon="trash"
            title="Clear activity log?"
            message="This removes all check-in and check-out history saved on this device. Scans that other manager phones still have will sync back. This can’t be undone."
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
              {`Triggered: ${formatLocalDateTime(
                toUtcIsoString(item.receivedAt) ?? '',
              )}`}
            </Text>
            {item.clearedAt !== null ? (
              <Text style={styles.evacTimestamp}>
                {`Ended: ${formatLocalDateTime(
                  toUtcIsoString(item.clearedAt) ?? '',
                )}`}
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
                    {`Marked safe: ${formatLocalDateTime(
                      toUtcIsoString(item.safeConfirmedAt) ?? '',
                    )}`}
                  </Text>
                ) : null}
                {item.qrTokenCode !== null ? (
                  <Text style={styles.evacTokenMeta}>
                    {`Evacuation QR: ${item.qrTokenCode} · ${(
                      item.qrTokenStatus ?? 'active'
                    ).toUpperCase()}`}
                    {item.qrTokenConsumedAt !== null
                      ? ` · Scanned ${formatLocalDateTime(
                          toUtcIsoString(item.qrTokenConsumedAt) ?? '',
                        )}`
                      : item.qrTokenIssuedAt !== null
                      ? ` · Issued ${formatLocalDateTime(
                          toUtcIsoString(item.qrTokenIssuedAt) ?? '',
                        )}`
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
  /** Null until the number is known. */
  value: number | null;
  tint: string;
  tintBackground: string;
  isSelected?: boolean;
  /** When set, the tile opens the list behind its number. */
  onPress?: () => void;
}

function StatTile({
  icon,
  label,
  value,
  tint,
  tintBackground,
  isSelected = false,
  onPress,
}: StatTileProps) {
  const accessibilityLabel = `${label}, ${value ?? 'not available yet'}`;
  const content = (
    <>
      <View style={[styles.statIcon, { backgroundColor: tintBackground }]}>
        <Icon name={icon} size={16} color={tint} />
      </View>
      <Text style={styles.statValue}>{value ?? '—'}</Text>
      <Text style={styles.statLabel} numberOfLines={1}>
        {label}
      </Text>
    </>
  );

  if (!onPress) {
    return (
      <View
        accessible
        accessibilityLabel={accessibilityLabel}
        style={styles.statTile}
      >
        {content}
      </View>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: isSelected }}
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [
        styles.statTile,
        isSelected && styles.statTileSelected,
        pressed && styles.pressed,
      ]}
    >
      {content}
    </Pressable>
  );
}

const FILTERS: Array<{ key: ActivityFilter; label: string }> = [
  { key: 'ALL', label: 'All' },
  { key: 'CHECK_IN', label: 'Check-ins' },
  { key: 'CHECK_OUT', label: 'Check-outs' },
];

const styles = StyleSheet.create({
  list: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  listContent: {
    padding: SPACING.lg,
    paddingBottom: SPACING.xxl,
  },
  listContentTablet: {
    width: '100%',
    alignSelf: 'center',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    backgroundColor: COLORS.background,
  },
  headerBlock: {
    gap: SPACING.md,
    marginBottom: SPACING.xs,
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
  statTileSelected: {
    borderColor: COLORS.primary,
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
  statLabel: {
    ...TYPOGRAPHY.caption,
    textAlign: 'center',
  },
  sectionTitle: {
    ...TYPOGRAPHY.overline,
    marginTop: SPACING.md,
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
