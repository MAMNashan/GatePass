import React, { useCallback } from 'react';
import {
  Pressable,
  RefreshControl,
  SectionList,
  SectionListData,
  SectionListRenderItemInfo,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { AppButton } from '../components/app-button';
import { ConfirmSheet } from '../components/confirm-sheet';
import { CustomCard } from '../components/custom-card';
import { Icon } from '../components/icon';
import {
  getNotificationVisualMeta,
  NotificationRow,
} from '../components/notification-row';
import { StatusBanner } from '../components/status-banner';
import {
  CARD_SHADOW,
  COLORS,
  RADIUS,
  SPACING,
  TYPOGRAPHY,
} from '../constants/theme';
import { useNotificationCentre } from '../hooks/use-notification-centre';
import { useTabletLayout } from '../hooks/use-tablet-layout';
import {
  AppNotification,
  NotificationDaySection,
  NotificationFilter,
} from '../types/notification';
import { formatLocalDateTime, toUtcIsoString } from '../utils/date-time';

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
  const { isTablet, maxContentWidth, horizontalPadding, sectionGap } =
    useTabletLayout();

  const {
    notifications,
    sections,
    unreadCount,
    filter,
    setFilter,
    refreshing,
    error,
    selectedNotification,
    isDeleteAllConfirmVisible,
    pendingDeleteNotification,
    swipeResetToken,
    handleRefresh,
    handlePressNotification,
    handleMarkAsRead,
    handleMarkAllAsRead,
    openDeleteAllConfirm,
    closeDeleteAllConfirm,
    confirmDeleteAll,
    requestDeleteNotification,
    cancelDeleteNotification,
    confirmDeleteNotification,
  } = useNotificationCentre();

  const keyExtractor = useCallback(
    (item: AppNotification): string => item.id,
    [],
  );

  const renderItem = useCallback(
    ({
      item,
    }: SectionListRenderItemInfo<AppNotification, NotificationDaySection>) => (
      <NotificationRow
        notification={item}
        isSelected={isTablet && selectedNotification?.id === item.id}
        swipeResetToken={swipeResetToken}
        onPress={handlePressNotification}
        onRequestDelete={requestDeleteNotification}
      />
    ),
    [
      handlePressNotification,
      isTablet,
      requestDeleteNotification,
      selectedNotification?.id,
      swipeResetToken,
    ],
  );

  const renderSectionHeader = useCallback(
    ({
      section,
    }: {
      section: SectionListData<AppNotification, NotificationDaySection>;
    }) => (
      <View
        style={styles.sectionHeaderWrap}
        testID={`notification-section-${section.title}`}
      >
        <Text style={styles.sectionHeaderText}>{section.title}</Text>
      </View>
    ),
    [],
  );

  const handleTriggerRefresh = useCallback(() => {
    handleRefresh().catch(() => undefined);
  }, [handleRefresh]);

  const listEmptyElement = (
    <CustomCard style={styles.emptyCard} testID="notifications-empty-state">
      <View style={styles.emptyIconOuter}>
        <View style={styles.emptyIconInner}>
          <Icon name="bell" size={26} color={COLORS.primary} />
        </View>
      </View>
      <Text style={styles.emptyTitle}>
        {filter === 'UNREAD' && notifications.length > 0
          ? 'You’re all caught up'
          : 'No notifications yet'}
      </Text>
      <Text style={styles.emptyText}>
        {filter === 'UNREAD' && notifications.length > 0
          ? 'Every notification has been read. Switch to All to review earlier updates.'
          : 'Site check-ins, visitor arrivals, and safety updates will appear here.'}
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
    <SectionList<AppNotification, NotificationDaySection>
      testID="notification-centre-list"
      sections={sections}
      keyExtractor={keyExtractor}
      renderItem={renderItem}
      renderSectionHeader={renderSectionHeader}
      ItemSeparatorComponent={RowSeparator}
      SectionSeparatorComponent={SectionGapSeparator}
      ListEmptyComponent={listEmptyElement}
      stickySectionHeadersEnabled={false}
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

  const selectedVisual = selectedNotification
    ? getNotificationVisualMeta(selectedNotification)
    : null;
  const hasNotifications = notifications.length > 0;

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
              hitSlop={8}
              onPress={onBack}
              style={({ pressed }) => [
                styles.headerIconButton,
                pressed && styles.pressed,
              ]}
            >
              <Icon name="arrowLeft" size={19} color={COLORS.textPrimary} />
            </Pressable>
          ) : null}

          <View style={styles.headerText}>
            <View style={styles.titleRow}>
              <Text
                accessibilityRole="header"
                style={styles.title}
                numberOfLines={1}
              >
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
                  numberOfLines={1}
                >
                  {unreadCount > 0 ? `${unreadCount} unread` : 'All read'}
                </Text>
              </View>
            </View>
            <Text style={styles.subtitle} numberOfLines={1}>
              Pull down to refresh · Swipe left to delete
            </Text>
          </View>

          <View style={styles.headerActions}>
            <Pressable
              testID="notification-mark-all-button"
              accessibilityRole="button"
              accessibilityLabel="Mark all notifications as read"
              accessibilityState={{ disabled: unreadCount === 0 }}
              disabled={unreadCount === 0}
              hitSlop={8}
              onPress={handleMarkAllAsRead}
              style={({ pressed }) => [
                styles.headerIconButton,
                unreadCount > 0
                  ? styles.markAllIconActive
                  : styles.headerIconDisabled,
                pressed && unreadCount > 0 && styles.pressed,
              ]}
            >
              <Icon
                name="checkCheck"
                size={18}
                color={
                  unreadCount > 0 ? COLORS.primaryPressed : COLORS.textMuted
                }
              />
            </Pressable>

            <Pressable
              testID="notification-delete-all-button"
              accessibilityRole="button"
              accessibilityLabel="Delete all notifications"
              accessibilityState={{ disabled: !hasNotifications }}
              disabled={!hasNotifications}
              hitSlop={8}
              onPress={openDeleteAllConfirm}
              style={({ pressed }) => [
                styles.headerIconButton,
                hasNotifications
                  ? styles.deleteAllIconActive
                  : styles.headerIconDisabled,
                pressed && hasNotifications && styles.pressed,
              ]}
            >
              <Icon
                name="trash"
                size={18}
                color={hasNotifications ? COLORS.danger : COLORS.textMuted}
              />
            </Pressable>
          </View>
        </View>

        <View
          accessibilityRole="tablist"
          style={styles.segmentedTrack}
          testID="notification-filter-tabs"
        >
          {FILTERS.map(tab => {
            const count =
              tab.key === 'ALL' ? notifications.length : unreadCount;
            const isSelected = filter === tab.key;
            const labelWithCount = `${tab.label} (${count})`;

            return (
              <Pressable
                key={tab.key}
                accessibilityRole="tab"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={labelWithCount}
                onPress={() => setFilter(tab.key)}
                style={({ pressed }) => [
                  styles.segmentedTab,
                  isSelected && styles.segmentedTabActive,
                  pressed && !isSelected && styles.pressed,
                ]}
              >
                <Text
                  style={[
                    styles.segmentedTabText,
                    isSelected && styles.segmentedTabTextActive,
                  ]}
                >
                  {labelWithCount}
                </Text>
              </Pressable>
            );
          })}
        </View>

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
              {selectedNotification && selectedVisual ? (
                <CustomCard
                  style={styles.detailCard}
                  testID="notification-detail-panel"
                >
                  <View style={styles.detailHeaderRow}>
                    <View
                      style={[
                        styles.detailIconCircle,
                        {
                          backgroundColor: selectedVisual.background,
                          borderColor: selectedVisual.border,
                        },
                      ]}
                      accessible={false}
                    >
                      <Icon
                        name={selectedVisual.icon}
                        size={22}
                        color={selectedVisual.tint}
                      />
                    </View>
                    <View style={styles.detailHeaderMeta}>
                      <Text style={styles.detailEyebrow}>
                        {selectedVisual.label.toUpperCase()}
                      </Text>
                      <Text style={styles.detailTitle}>
                        {selectedNotification.title}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.detailStatusPill,
                        selectedNotification.read
                          ? styles.detailStatusRead
                          : styles.detailStatusUnread,
                      ]}
                    >
                      <Text
                        style={[
                          styles.detailStatusText,
                          selectedNotification.read
                            ? styles.detailStatusTextRead
                            : styles.detailStatusTextUnread,
                        ]}
                      >
                        {selectedNotification.read ? 'Read' : 'Unread'}
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.detailBody}>
                    {selectedNotification.message ?? selectedNotification.body}
                  </Text>

                  <View style={styles.detailMetaStrip}>
                    <View style={styles.detailMetaCell}>
                      <Text style={styles.detailMetaLabel}>Site</Text>
                      <Text style={styles.detailMetaValue} numberOfLines={1}>
                        {selectedNotification.siteId}
                      </Text>
                    </View>
                    <View style={styles.detailMetaDivider} accessible={false} />
                    <View style={styles.detailMetaCell}>
                      <Text style={styles.detailMetaLabel}>
                        {selectedNotification.workerId ? 'Worker' : 'Category'}
                      </Text>
                      <Text style={styles.detailMetaValue} numberOfLines={1}>
                        {selectedNotification.workerId ?? selectedVisual.label}
                      </Text>
                    </View>
                    <View style={styles.detailMetaDivider} accessible={false} />
                    <View
                      style={[styles.detailMetaCell, styles.detailMetaCellWide]}
                    >
                      <Text style={styles.detailMetaLabel}>Received</Text>
                      <Text style={styles.detailMetaValue} numberOfLines={1}>
                        {formatLocalDateTime(
                          toUtcIsoString(selectedNotification.timestamp) ?? '',
                        )}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.detailFooterRow}>
                    {selectedNotification.read ? (
                      <View
                        style={styles.alreadyReadRow}
                        testID="notification-detail-already-read"
                      >
                        <Icon
                          name="checkCheck"
                          size={16}
                          color={COLORS.success}
                        />
                        <Text style={styles.alreadyReadText}>Already read</Text>
                      </View>
                    ) : (
                      <AppButton
                        label="Mark as read"
                        icon="check"
                        variant="outline"
                        size="sm"
                        onPress={() =>
                          handleMarkAsRead(selectedNotification.id)
                        }
                        style={styles.detailFooterButton}
                      />
                    )}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Delete ${selectedNotification.title}`}
                      hitSlop={8}
                      onPress={() =>
                        requestDeleteNotification(selectedNotification)
                      }
                      style={({ pressed }) => [
                        styles.detailDeleteButton,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Icon name="trash" size={16} color={COLORS.danger} />
                    </Pressable>
                  </View>
                </CustomCard>
              ) : (
                <CustomCard style={styles.detailEmptyCard}>
                  <View style={styles.emptyIconInner}>
                    <Icon name="bell" size={22} color={COLORS.primary} />
                  </View>
                  <Text style={styles.detailTitle}>
                    No notification selected
                  </Text>
                  <Text style={styles.detailBody}>
                    Select any notification on the left to inspect full event
                    details.
                  </Text>
                </CustomCard>
              )}
            </View>
          </View>
        ) : (
          <View style={styles.phoneListWrap}>{listElement}</View>
        )}
      </View>

      <ConfirmSheet
        visible={isDeleteAllConfirmVisible}
        icon="trash"
        title="Delete all notifications?"
        message="This will permanently remove all notifications from this device."
        confirmLabel="Delete All"
        confirmAccessibilityLabel="Confirm delete all notifications"
        onConfirm={confirmDeleteAll}
        onCancel={closeDeleteAllConfirm}
        testID="delete-all-notifications-sheet"
      />

      <ConfirmSheet
        visible={pendingDeleteNotification !== null}
        icon="trash"
        title="Delete this notification?"
        message={
          pendingDeleteNotification
            ? `"${pendingDeleteNotification.title}" will be permanently removed from this device.`
            : ''
        }
        confirmLabel="Delete"
        confirmAccessibilityLabel="Confirm delete notification"
        onConfirm={confirmDeleteNotification}
        onCancel={cancelDeleteNotification}
        testID="delete-notification-sheet"
      />
    </View>
  );
}

function RowSeparator() {
  return <View style={styles.separator} />;
}

function SectionGapSeparator() {
  return <View style={styles.sectionGap} />;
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
    gap: SPACING.sm + 2,
  },
  headerIconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    ...CARD_SHADOW,
  },
  markAllIconActive: {
    borderColor: COLORS.primaryBorder,
    backgroundColor: COLORS.primaryLight,
  },
  deleteAllIconActive: {
    borderColor: COLORS.dangerBorder,
    backgroundColor: COLORS.dangerLight,
  },
  headerIconDisabled: {
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceAlt,
    opacity: 0.55,
  },
  headerText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs + 2,
    flexShrink: 0,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs + 2,
  },
  title: {
    ...TYPOGRAPHY.title,
    fontSize: 22,
    lineHeight: 28,
    flexShrink: 1,
  },
  subtitle: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
  unreadPill: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 2,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    flexShrink: 0,
  },
  unreadPillClear: {
    backgroundColor: COLORS.surfaceAlt,
    borderColor: COLORS.border,
  },
  unreadPillText: {
    fontSize: 11,
    color: COLORS.primaryPressed,
    fontWeight: '700',
  },
  unreadPillTextClear: {
    color: COLORS.textMuted,
  },
  segmentedTrack: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 4,
  },
  segmentedTab: {
    flex: 1,
    minHeight: 38,
    borderRadius: RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
  },
  segmentedTabActive: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...CARD_SHADOW,
  },
  segmentedTabText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  segmentedTabTextActive: {
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  sectionHeaderWrap: {
    paddingTop: SPACING.xs,
    paddingBottom: SPACING.xs + 2,
    paddingHorizontal: SPACING.xs,
  },
  sectionHeaderText: {
    ...TYPOGRAPHY.overline,
    fontSize: 11,
    color: COLORS.textMuted,
    letterSpacing: 1.1,
    textTransform: 'uppercase',
  },
  tabletGrid: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  tabletListColumn: {
    flex: 1.15,
    minWidth: 0,
  },
  tabletDetailColumn: {
    flex: 0.85,
    minWidth: 0,
  },
  phoneListWrap: {
    flex: 1,
  },
  listContent: {
    paddingBottom: SPACING.xxl,
  },
  separator: {
    height: SPACING.sm + 2,
  },
  sectionGap: {
    height: SPACING.xs,
  },
  emptyCard: {
    alignItems: 'center',
    gap: SPACING.sm + 2,
    paddingVertical: SPACING.xxl,
    paddingHorizontal: SPACING.xl,
    borderRadius: RADIUS.xl,
    ...CARD_SHADOW,
  },
  emptyIconOuter: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.xs,
  },
  emptyIconInner: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    ...TYPOGRAPHY.heading,
    textAlign: 'center',
  },
  emptyText: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
    textAlign: 'center',
    maxWidth: 320,
  },
  detailCard: {
    gap: SPACING.md + 2,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg + 2,
    ...CARD_SHADOW,
  },
  detailEmptyCard: {
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.xxl,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADIUS.xl,
    ...CARD_SHADOW,
  },
  detailHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
  },
  detailIconCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  detailHeaderMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  detailEyebrow: {
    ...TYPOGRAPHY.overline,
    fontSize: 10,
    color: COLORS.primary,
    letterSpacing: 1,
  },
  detailTitle: {
    ...TYPOGRAPHY.heading,
    color: COLORS.textPrimary,
  },
  detailStatusPill: {
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    flexShrink: 0,
  },
  detailStatusUnread: {
    backgroundColor: COLORS.primaryLight,
    borderColor: COLORS.primaryBorder,
  },
  detailStatusRead: {
    backgroundColor: COLORS.surfaceAlt,
    borderColor: COLORS.border,
  },
  detailStatusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  detailStatusTextUnread: {
    color: COLORS.primaryPressed,
  },
  detailStatusTextRead: {
    color: COLORS.textMuted,
  },
  detailBody: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
    lineHeight: 22,
  },
  detailMetaStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.sm + 2,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  detailMetaCell: {
    flex: 0.9,
    minWidth: 0,
    gap: 2,
  },
  detailMetaCellWide: {
    flex: 1.4,
  },
  detailMetaDivider: {
    width: 1,
    alignSelf: 'stretch',
    backgroundColor: COLORS.border,
  },
  detailMetaLabel: {
    fontSize: 11,
    color: COLORS.textMuted,
    fontWeight: '600',
  },
  detailMetaValue: {
    fontSize: 13,
    color: COLORS.textPrimary,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  detailFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  detailFooterButton: {
    flex: 1,
  },
  detailDeleteButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: COLORS.dangerBorder,
    backgroundColor: COLORS.dangerLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  alreadyReadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs + 2,
    paddingVertical: SPACING.xs,
  },
  alreadyReadText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.successDark,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.72,
  },
});
