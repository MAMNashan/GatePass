import React, { useCallback } from 'react';
import {
  FlatList,
  ListRenderItemInfo,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { AppButton } from '../components/app-button';
import { CustomCard } from '../components/custom-card';
import { Icon } from '../components/icon';
import { NotificationRow } from '../components/notification-row';
import { SegmentedTabs } from '../components/segmented-tabs';
import { StatusBanner } from '../components/status-banner';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { useNotificationCentre } from '../hooks/use-notification-centre';
import { useTabletLayout } from '../hooks/use-tablet-layout';
import { AppNotification, NotificationFilter } from '../types/notification';
import { formatDateTime } from '../utils/date-formatter';

interface NotificationCentreScreenProps {
  onBack?: () => void;
}

const FILTERS: ReadonlyArray<{ key: NotificationFilter; label: string }> = [
  { key: 'ALL', label: 'All' },
  { key: 'UNREAD', label: 'Unread' },
];

export function NotificationCentreScreen({
  onBack,
}: NotificationCentreScreenProps) {
  const {
    isTablet,
    maxContentWidth,
    horizontalPadding,
    sectionGap,
    minTouchTarget,
  } = useTabletLayout();

  const {
    notifications,
    filteredNotifications,
    unreadCount,
    filter,
    setFilter,
    refreshing,
    error,
    selectedNotification,
    handleRefresh,
    handlePressNotification,
    handleMarkAllAsRead,
  } = useNotificationCentre();

  const keyExtractor = useCallback(
    (item: AppNotification): string => item.id,
    [],
  );

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<AppNotification>) => (
      <NotificationRow
        notification={item}
        isSelected={isTablet && selectedNotification?.id === item.id}
        onPress={handlePressNotification}
      />
    ),
    [handlePressNotification, isTablet, selectedNotification?.id],
  );

  const handleTriggerRefresh = useCallback(() => {
    handleRefresh().catch(() => undefined);
  }, [handleRefresh]);

  const listEmptyElement = (
    <CustomCard style={styles.emptyCard} testID="notifications-empty-state">
      <View style={styles.emptyIcon}>
        <Icon name="bell" size={26} color={COLORS.primary} />
      </View>
      <Text style={styles.emptyTitle}>
        {filter === 'UNREAD' && notifications.length > 0
          ? 'You’re all caught up'
          : 'No notifications yet'}
      </Text>
      <Text style={styles.emptyText}>
        {filter === 'UNREAD' && notifications.length > 0
          ? 'Every notification has been read. Switch to All to review earlier updates.'
          : 'Site check-ins, visitor updates, and safety reminders will appear here.'}
      </Text>
      {filter === 'UNREAD' && notifications.length > 0 ? (
        <AppButton
          label="Show all notifications"
          variant="outline"
          size="sm"
          onPress={() => setFilter('ALL')}
        />
      ) : null}
    </CustomCard>
  );

  const listElement = (
    <FlatList
      testID="notification-centre-list"
      data={filteredNotifications}
      keyExtractor={keyExtractor}
      renderItem={renderItem}
      ItemSeparatorComponent={RowSeparator}
      ListEmptyComponent={listEmptyElement}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={handleTriggerRefresh}
          tintColor={COLORS.primary}
        />
      }
      showsVerticalScrollIndicator={false}
      contentContainerStyle={styles.listContent}
    />
  );

  return (
    <View
      style={[styles.root, { paddingHorizontal: horizontalPadding }]}
      testID="notification-centre-screen"
    >
      <View
        style={[
          styles.inner,
          isTablet && { maxWidth: maxContentWidth },
          { gap: sectionGap },
        ]}
      >
        <View style={styles.header}>
          {onBack ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back"
              onPress={onBack}
              style={({ pressed }) => [
                styles.backButton,
                { minWidth: minTouchTarget, minHeight: minTouchTarget },
                pressed && styles.pressed,
              ]}
            >
              <Icon name="arrowLeft" size={20} color={COLORS.textPrimary} />
            </Pressable>
          ) : null}

          <View style={styles.headerText}>
            <View style={styles.titleRow}>
              <Text accessibilityRole="header" style={styles.title}>
                Notifications
              </Text>
              <View
                style={[
                  styles.unreadPill,
                  unreadCount === 0 && styles.unreadPillClear,
                ]}
                testID="notification-centre-unread-count"
              >
                <Text
                  style={[
                    styles.unreadPillText,
                    unreadCount === 0 && styles.unreadPillTextClear,
                  ]}
                >
                  {unreadCount > 0 ? `${unreadCount} unread` : 'All read'}
                </Text>
              </View>
            </View>
            <Text style={styles.subtitle}>
              Pull down to refresh site alerts and gate updates
            </Text>
          </View>

          {unreadCount > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Mark all as read"
              onPress={handleMarkAllAsRead}
              style={({ pressed }) => [
                styles.markAllButton,
                pressed && styles.pressed,
              ]}
            >
              <Icon name="checkCheck" size={16} color={COLORS.primary} />
              <Text style={styles.markAllText}>Mark all as read</Text>
            </Pressable>
          ) : null}
        </View>

        <SegmentedTabs
          tabs={FILTERS.map(tab => ({
            key: tab.key,
            label: tab.label,
            count: tab.key === 'ALL' ? notifications.length : unreadCount,
          }))}
          value={filter}
          onChange={setFilter}
        />

        {error ? (
          <StatusBanner
            variant="error"
            message={error}
            onRetry={handleTriggerRefresh}
          />
        ) : null}

        {isTablet ? (
          <View
            style={[styles.tabletGrid, { gap: sectionGap }]}
            testID="notification-centre-tablet-grid"
          >
            <View style={styles.tabletListColumn}>{listElement}</View>
            <View style={styles.tabletDetailColumn}>
              {selectedNotification ? (
                <CustomCard
                  style={styles.detailCard}
                  testID="notification-detail-panel"
                >
                  <Text style={styles.detailEyebrow}>
                    {selectedNotification.category} ·{' '}
                    {selectedNotification.siteId}
                  </Text>
                  <Text style={styles.detailTitle}>
                    {selectedNotification.title}
                  </Text>
                  <Text style={styles.detailTimestamp}>
                    {formatDateTime(selectedNotification.timestamp)} ·{' '}
                    {selectedNotification.read ? 'Read' : 'Unread'}
                  </Text>
                  <Text style={styles.detailBody}>
                    {selectedNotification.body}
                  </Text>
                </CustomCard>
              ) : (
                <CustomCard style={styles.detailCard}>
                  <Text style={styles.detailTitle}>
                    No notification selected
                  </Text>
                  <Text style={styles.detailBody}>
                    Choose any notification from the list to view full details.
                  </Text>
                </CustomCard>
              )}
            </View>
          </View>
        ) : (
          <View style={styles.phoneListWrap}>{listElement}</View>
        )}
      </View>
    </View>
  );
}

function RowSeparator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.background,
    paddingTop: SPACING.lg,
  },
  inner: {
    flex: 1,
    width: '100%',
    alignSelf: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  backButton: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: {
    flex: 1,
    minWidth: 160,
    gap: 2,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  title: {
    ...TYPOGRAPHY.title,
  },
  subtitle: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
  unreadPill: {
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
  },
  unreadPillClear: {
    backgroundColor: COLORS.surfaceAlt,
    borderColor: COLORS.border,
  },
  unreadPillText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.primaryPressed,
    fontWeight: '700',
  },
  unreadPillTextClear: {
    color: COLORS.textMuted,
  },
  markAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 38,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    backgroundColor: COLORS.primaryLight,
  },
  markAllText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.primaryPressed,
    fontWeight: '700',
  },
  tabletGrid: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  tabletListColumn: {
    flex: 1.2,
    minWidth: 0,
  },
  tabletDetailColumn: {
    flex: 0.8,
    minWidth: 0,
  },
  phoneListWrap: {
    flex: 1,
  },
  listContent: {
    paddingBottom: SPACING.xxl,
  },
  separator: {
    height: SPACING.sm,
  },
  emptyCard: {
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.xl,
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
    textAlign: 'center',
  },
  emptyText: {
    ...TYPOGRAPHY.body,
    textAlign: 'center',
  },
  detailCard: {
    gap: SPACING.sm,
  },
  detailEyebrow: {
    ...TYPOGRAPHY.overline,
    color: COLORS.primary,
  },
  detailTitle: {
    ...TYPOGRAPHY.heading,
    color: COLORS.textPrimary,
  },
  detailTimestamp: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textMuted,
    fontVariant: ['tabular-nums'],
  },
  detailBody: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
    marginTop: SPACING.xs,
  },
  pressed: {
    opacity: 0.72,
  },
});
