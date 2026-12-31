import React, { useCallback, useRef } from 'react';
import {
  ActivityIndicator,
  FlatList,
  ListRenderItemInfo,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { AppButton } from '../components/app-button';
import { AppTextInput } from '../components/app-text-input';
import { CustomCard } from '../components/custom-card';
import { Icon } from '../components/icon';
import { SiteLeadSearchPreview } from '../components/site-lead-search-preview';
import {
  getSiteLeadWorkerItemLayout,
  SiteLeadWorkerRow,
  SiteLeadWorkerRowSeparator,
} from '../components/site-lead-worker-row';
import { SiteLeadWorkerSummaryCard } from '../components/site-lead-worker-summary-card';
import { VisitorQrScannerCard } from '../components/visitor-qr-scanner-card';
import { APP_CONFIG } from '../constants/config';
import {
  CARD_SHADOW,
  COLORS,
  RADIUS,
  SPACING,
  TYPOGRAPHY,
} from '../constants/theme';
import { useRenderProfiler } from '../hooks/use-render-profiler';
import { useSiteLeadCheckIn } from '../hooks/use-site-lead-check-in';
import { useTabletLandscapeLock } from '../hooks/use-tablet-landscape-lock';
import { useTabletLayout } from '../hooks/use-tablet-layout';
import {
  SiteLeadWorkerCandidate,
  SiteLeadWorkerSearchAdapter,
} from '../types/site-lead';
import { formatLocalTime, toUtcIsoString } from '../utils/date-time';

export const SITE_LEAD_FLATLIST_TUNING = {
  initialNumToRender: 15,
  maxToRenderPerBatch: 15,
  windowSize: 7,
  updateCellsBatchingPeriod: 50,
  onEndReachedThreshold: 0.4,
  removeClippedSubviews: true,
} as const;

interface SiteLeadModeScreenProps {
  onBack?: () => void;
  gateId?: string;
  pageSize?: number;
  searchDebounceMs?: number;
  includeMockDirectory?: boolean;
  searchAdapter?: SiteLeadWorkerSearchAdapter;
}

export function SiteLeadModeScreen({
  onBack,
  gateId,
  pageSize,
  searchDebounceMs,
  includeMockDirectory,
  searchAdapter,
}: SiteLeadModeScreenProps) {
  useTabletLandscapeLock(true);
  useRenderProfiler('SiteLeadModeScreen');

  const {
    isTablet,
    maxContentWidth,
    horizontalPadding,
    sectionGap,
    minTouchTarget,
  } = useTabletLayout();
  const listRef = useRef<FlatList<SiteLeadWorkerCandidate>>(null);

  const {
    gateId: activeGateId,
    isOnline,
    cameraPermission,
    manualId,
    setManualId,
    submitManualLookup,
    query,
    setQuery,
    clearQuery,
    filteredCandidates,
    quickSearchMatches,
    isShortSearchQuery,
    totalMatches,
    hasMore,
    isSearching,
    searchError,
    loadMore,
    retrySearch,
    selectedWorker,
    selectedWorkerSyncStatus,
    lastScanNotice,
    clearScanNotice,
    selectWorker,
    clearSelection,
    scanError,
    clearScanError,
    handleScanWorker,
    conflict,
    dismissConflict,
    confirmConflictOverride,
    feedback,
    clearFeedback,
    isSubmitting,
    submittingAction,
    submitAction,
    queuedActions,
    lastSyncError,
    isRetryingSync,
    retryQueue,
    demoTriggers,
  } = useSiteLeadCheckIn({
    gateId,
    pageSize,
    searchDebounceMs,
    includeMockDirectory,
    searchAdapter,
  });

  const selectedWorkerId = selectedWorker?.workerId ?? null;

  const handleManualFallback = useCallback(() => {
    clearScanError();
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
  }, [clearScanError]);

  const handleRequestPermission = useCallback(() => {
    cameraPermission.requestPermission().catch(() => undefined);
  }, [cameraPermission]);

  const handleOpenSettings = useCallback(() => {
    cameraPermission.openSettings().catch(() => undefined);
  }, [cameraPermission]);

  const handleCheckIn = useCallback(() => {
    submitAction('CHECK_IN').catch(() => undefined);
  }, [submitAction]);

  const handleCheckOut = useCallback(() => {
    submitAction('CHECK_OUT').catch(() => undefined);
  }, [submitAction]);

  const handleConfirmOverride = useCallback(() => {
    confirmConflictOverride().catch(() => undefined);
  }, [confirmConflictOverride]);

  const handleRetryQueue = useCallback(() => {
    retryQueue().catch(() => undefined);
  }, [retryQueue]);

  const keyExtractor = useCallback(
    (item: SiteLeadWorkerCandidate): string => item.workerId,
    [],
  );

  const renderWorkerItem = useCallback(
    ({ item }: ListRenderItemInfo<SiteLeadWorkerCandidate>) => (
      <SiteLeadWorkerRow
        worker={item}
        isSelected={item.workerId === selectedWorkerId}
        onSelect={selectWorker}
      />
    ),
    [selectWorker, selectedWorkerId],
  );

  const handleEndReached = useCallback(() => {
    if (hasMore && !isSearching && !searchError) {
      loadMore();
    }
  }, [hasMore, isSearching, loadMore, searchError]);

  const headerSection = (
    <View style={styles.header}>
      {onBack ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to Gate Scanner"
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
        <Text accessibilityRole="header" style={styles.title}>
          Site Lead Mode
        </Text>
        <Text style={styles.subtitle}>
          {APP_CONFIG.CURRENT_SITE_ID} · {activeGateId}
        </Text>
      </View>
    </View>
  );

  const scannerSection = (
    <View style={[styles.columnStack, { gap: sectionGap }]}>
      <VisitorQrScannerCard
        testID="site-lead-qr-scanner"
        eyebrow="WORKER QR / BADGE SCANNER"
        frameTitle="Position worker QR or badge in frame"
        fallbackText="Scan a worker pass or badge, or enter a worker ID manually below."
        demoLabel="Dev / demo worker scans"
        demoTriggers={demoTriggers}
        permissionStatus={cameraPermission.status}
        onRequestPermission={handleRequestPermission}
        onOpenSettings={handleOpenSettings}
        onManualFallback={handleManualFallback}
        onScan={handleScanWorker}
      />

      <CustomCard style={styles.card} testID="site-lead-manual-id-card">
        <Text style={styles.sectionEyebrow}>MANUAL ID FALLBACK</Text>
        <View style={styles.manualLookupRow}>
          <View style={styles.flexInput}>
            <AppTextInput
              label="Worker ID or badge"
              placeholder="e.g. W001 or BADGE-W001"
              value={manualId}
              onChangeText={setManualId}
              onClear={() => setManualId('')}
              clearAccessibilityLabel="Clear worker ID"
              autoCapitalize="characters"
              autoCorrect={false}
              returnKeyType="search"
              onSubmitEditing={submitManualLookup}
              testID="site-lead-manual-id-input"
            />
          </View>
          <AppButton
            label="Look Up"
            accessibilityLabel="Look up worker by ID"
            icon="search"
            variant="secondary"
            size="md"
            onPress={submitManualLookup}
            style={styles.lookupButton}
          />
        </View>
      </CustomCard>
    </View>
  );

  const searchHeaderCard = (
    <CustomCard style={styles.card} testID="site-lead-search-card">
      <View style={styles.cardHeaderRow}>
        <Text style={styles.sectionEyebrow}>
          WORKER SEARCH ({totalMatches})
        </Text>
      </View>

      <AppTextInput
        label="Search worker"
        placeholder="Type 2+ chars: name, W001, or BADGE-W005"
        value={query}
        onChangeText={setQuery}
        onClear={clearQuery}
        clearAccessibilityLabel="Clear search"
        helperText={
          isShortSearchQuery
            ? 'Type at least 2 characters for instant worker matches.'
            : undefined
        }
        autoCapitalize="none"
        autoCorrect={false}
        testID="site-lead-search-input"
      />

      {quickSearchMatches.length > 0 ? (
        <SiteLeadSearchPreview
          matches={quickSearchMatches}
          selectedWorkerId={selectedWorkerId}
          onSelect={selectWorker}
        />
      ) : null}
    </CustomCard>
  );

  const showQueueBanner =
    !isOnline || queuedActions.length > 0 || lastSyncError !== null;

  const statusAndActionsSection = (
    <View style={[styles.columnStack, { gap: sectionGap }]}>
      {showQueueBanner ? (
        <CustomCard style={styles.queueCard} testID="site-lead-queue-banner">
          <View style={styles.alertHeaderRow}>
            <Icon
              name={isOnline ? 'refresh' : 'wifiOff'}
              size={18}
              color={COLORS.warning}
            />
            <Text style={styles.queueTitle}>
              {!isOnline
                ? `Offline · ${queuedActions.length} queued ${
                    queuedActions.length === 1 ? 'action' : 'actions'
                  }`
                : `${queuedActions.length} queued ${
                    queuedActions.length === 1 ? 'action' : 'actions'
                  } pending sync`}
            </Text>
          </View>
          <Text style={styles.queueMessage}>
            {lastSyncError ??
              'Gate actions are saved locally and will sync automatically when connected.'}
          </Text>
          {queuedActions.length > 0 ? (
            <AppButton
              label="Retry Sync"
              icon="refresh"
              variant="outline"
              size="sm"
              loading={isRetryingSync}
              onPress={handleRetryQueue}
            />
          ) : null}
        </CustomCard>
      ) : null}

      {scanError ? (
        <CustomCard style={styles.errorCard} testID="site-lead-scan-error">
          <View style={styles.alertHeaderRow}>
            <Icon name="alertTriangle" size={18} color={COLORS.dangerDark} />
            <Text style={styles.errorTitle}>Worker lookup failed</Text>
          </View>
          <Text style={styles.errorMessage}>{scanError}</Text>
          <View style={styles.inlineActionRow}>
            <AppButton
              label="Try Again"
              variant="outline"
              size="sm"
              onPress={clearScanError}
              style={styles.flexButton}
            />
            <AppButton
              label="Search Manually"
              variant="ghost"
              size="sm"
              onPress={handleManualFallback}
              style={styles.flexButton}
            />
          </View>
        </CustomCard>
      ) : null}

      {lastScanNotice ? (
        <View
          style={styles.scanNoticeCard}
          testID="site-lead-scan-match-notice"
        >
          <View style={styles.scanNoticeIcon} accessible={false}>
            <Icon name="check" size={16} color={COLORS.successDark} />
          </View>
          <View style={styles.scanNoticeBody}>
            <Text style={styles.scanNoticeEyebrow}>MATCHED WORKER</Text>
            <Text style={styles.scanNoticeText}>{lastScanNotice}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss match notice"
            hitSlop={8}
            onPress={clearScanNotice}
            style={({ pressed }) => [
              styles.iconCloseButton,
              pressed && styles.pressed,
            ]}
          >
            <Icon name="x" size={15} color={COLORS.successDark} />
          </Pressable>
        </View>
      ) : null}

      <SiteLeadWorkerSummaryCard
        worker={selectedWorker}
        gateId={activeGateId}
        syncStatus={selectedWorkerSyncStatus}
        isSubmitting={isSubmitting}
        submittingAction={submittingAction}
        onCheckIn={handleCheckIn}
        onCheckOut={handleCheckOut}
        onClear={clearSelection}
      />

      {conflict ? (
        <CustomCard
          style={styles.conflictCard}
          testID="site-lead-conflict-card"
        >
          <View style={styles.alertHeaderRow}>
            <Icon name="alertTriangle" size={18} color={COLORS.warning} />
            <Text style={styles.conflictTitle}>
              {conflict.code === 'CONFLICT_ALREADY_IN'
                ? 'Worker already checked in'
                : 'Worker already checked out'}
            </Text>
          </View>
          <Text style={styles.conflictMessage}>{conflict.message}</Text>
          <View style={styles.inlineActionRow}>
            <AppButton
              label="Cancel"
              variant="outline"
              size="sm"
              onPress={dismissConflict}
              style={styles.flexButton}
            />
            <AppButton
              label="Confirm Override"
              variant="danger"
              size="sm"
              disabled={isSubmitting}
              loading={isSubmitting}
              onPress={handleConfirmOverride}
              style={styles.flexButton}
            />
          </View>
        </CustomCard>
      ) : null}

      {feedback ? (
        <CustomCard
          style={[
            styles.feedbackCard,
            feedback.tone === 'success' && styles.feedbackSuccess,
            feedback.tone === 'warning' && styles.feedbackWarning,
            feedback.tone === 'error' && styles.feedbackError,
          ]}
          testID="site-lead-action-feedback"
        >
          <View style={styles.cardHeaderRow}>
            <View style={styles.alertHeaderRow}>
              <Icon
                name={
                  feedback.tone === 'success'
                    ? 'check'
                    : feedback.tone === 'warning'
                    ? 'clock'
                    : 'alertTriangle'
                }
                size={18}
                color={
                  feedback.tone === 'success'
                    ? COLORS.successDark
                    : feedback.tone === 'warning'
                    ? COLORS.warning
                    : COLORS.dangerDark
                }
              />
              <Text style={styles.feedbackTitle}>
                {feedback.tone === 'success'
                  ? 'Attendance recorded'
                  : feedback.tone === 'warning'
                  ? 'Saved offline'
                  : 'Action blocked'}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Dismiss notification"
              hitSlop={8}
              onPress={clearFeedback}
              style={({ pressed }) => [
                styles.iconCloseButton,
                pressed && styles.pressed,
              ]}
            >
              <Icon name="x" size={15} color={COLORS.textSecondary} />
            </Pressable>
          </View>
          <Text style={styles.feedbackMessage}>{feedback.message}</Text>
          <Text style={styles.feedbackMeta}>
            {feedback.gateId} ·{' '}
            {formatLocalTime(toUtcIsoString(feedback.timestamp) ?? '')}
          </Text>
        </CustomCard>
      ) : null}
    </View>
  );

  const listEmptyElement = searchError ? (
    <CustomCard style={styles.emptyState} testID="site-lead-search-error">
      <Icon name="alertTriangle" size={24} color={COLORS.dangerDark} />
      <Text style={styles.emptyTitle}>Search failed</Text>
      <Text style={styles.emptySubtitle}>{searchError}</Text>
      <AppButton
        label="Retry Search"
        variant="outline"
        size="sm"
        onPress={retrySearch}
      />
    </CustomCard>
  ) : isSearching ? (
    <CustomCard style={styles.emptyState} testID="site-lead-search-loading">
      <ActivityIndicator color={COLORS.primary} />
      <Text style={styles.emptySubtitle}>Searching workers…</Text>
    </CustomCard>
  ) : (
    <CustomCard style={styles.emptyState} testID="site-lead-search-empty">
      <Icon name="search" size={24} color={COLORS.textMuted} />
      <Text style={styles.emptyTitle}>No matching workers found</Text>
      <Text style={styles.emptySubtitle}>
        Check the spelling, worker ID, badge number, or role and try again.
      </Text>
      {query.trim().length > 0 ? (
        <AppButton
          label="Clear search"
          variant="outline"
          size="sm"
          onPress={clearQuery}
        />
      ) : null}
    </CustomCard>
  );

  const listFooterElement =
    filteredCandidates.length > 0 ? (
      <View style={styles.listFooter}>
        {hasMore ? (
          <AppButton
            label="Load more workers"
            variant="outline"
            size="sm"
            loading={isSearching}
            onPress={loadMore}
          />
        ) : (
          <Text style={styles.listFooterMeta}>
            Showing all {filteredCandidates.length} matching{' '}
            {filteredCandidates.length === 1 ? 'worker' : 'workers'}
          </Text>
        )}
      </View>
    ) : undefined;

  const listData = searchError ? [] : filteredCandidates;

  if (isTablet) {
    const tabletLeftHeader = (
      <View style={[styles.listHeaderStack, { gap: sectionGap }]}>
        {scannerSection}
        {searchHeaderCard}
      </View>
    );

    return (
      <View
        style={[styles.screenRoot, { paddingHorizontal: horizontalPadding }]}
      >
        <View
          style={[
            styles.tabletContainer,
            { maxWidth: maxContentWidth, gap: sectionGap },
          ]}
        >
          {headerSection}
          <View
            style={[styles.tabletGrid, { gap: sectionGap }]}
            testID="site-lead-tablet-grid"
          >
            <View style={styles.tabletColumn}>
              <FlatList
                ref={listRef}
                testID="site-lead-worker-list"
                data={listData}
                keyExtractor={keyExtractor}
                renderItem={renderWorkerItem}
                ItemSeparatorComponent={SiteLeadWorkerRowSeparator}
                getItemLayout={getSiteLeadWorkerItemLayout}
                ListHeaderComponent={tabletLeftHeader}
                ListEmptyComponent={listEmptyElement}
                ListFooterComponent={listFooterElement}
                extraData={selectedWorkerId}
                initialNumToRender={
                  SITE_LEAD_FLATLIST_TUNING.initialNumToRender
                }
                maxToRenderPerBatch={
                  SITE_LEAD_FLATLIST_TUNING.maxToRenderPerBatch
                }
                windowSize={SITE_LEAD_FLATLIST_TUNING.windowSize}
                updateCellsBatchingPeriod={
                  SITE_LEAD_FLATLIST_TUNING.updateCellsBatchingPeriod
                }
                removeClippedSubviews={
                  SITE_LEAD_FLATLIST_TUNING.removeClippedSubviews
                }
                onEndReached={handleEndReached}
                onEndReachedThreshold={
                  SITE_LEAD_FLATLIST_TUNING.onEndReachedThreshold
                }
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.listContent}
              />
            </View>
            <ScrollView
              style={styles.tabletColumn}
              contentContainerStyle={styles.rightColumnContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {statusAndActionsSection}
            </ScrollView>
          </View>
        </View>
      </View>
    );
  }

  const phoneListHeader = (
    <View style={[styles.listHeaderStack, { gap: sectionGap }]}>
      {headerSection}
      {scannerSection}
      {statusAndActionsSection}
      {searchHeaderCard}
    </View>
  );

  return (
    <View style={styles.screenRoot} testID="site-lead-phone-stack">
      <FlatList
        ref={listRef}
        testID="site-lead-worker-list"
        data={listData}
        keyExtractor={keyExtractor}
        renderItem={renderWorkerItem}
        ItemSeparatorComponent={SiteLeadWorkerRowSeparator}
        getItemLayout={getSiteLeadWorkerItemLayout}
        ListHeaderComponent={phoneListHeader}
        ListEmptyComponent={listEmptyElement}
        ListFooterComponent={listFooterElement}
        extraData={selectedWorkerId}
        initialNumToRender={SITE_LEAD_FLATLIST_TUNING.initialNumToRender}
        maxToRenderPerBatch={SITE_LEAD_FLATLIST_TUNING.maxToRenderPerBatch}
        windowSize={SITE_LEAD_FLATLIST_TUNING.windowSize}
        updateCellsBatchingPeriod={
          SITE_LEAD_FLATLIST_TUNING.updateCellsBatchingPeriod
        }
        removeClippedSubviews={SITE_LEAD_FLATLIST_TUNING.removeClippedSubviews}
        onEndReached={handleEndReached}
        onEndReachedThreshold={SITE_LEAD_FLATLIST_TUNING.onEndReachedThreshold}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.phoneListContent,
          { paddingHorizontal: horizontalPadding },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  tabletContainer: {
    flex: 1,
    width: '100%',
    alignSelf: 'center',
    paddingTop: SPACING.lg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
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
    gap: 2,
  },
  title: {
    ...TYPOGRAPHY.title,
  },
  subtitle: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
  tabletGrid: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  tabletColumn: {
    flex: 1,
    minWidth: 0,
  },
  listContent: {
    paddingBottom: SPACING.xxl,
  },
  phoneListContent: {
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.xxl,
  },
  rightColumnContent: {
    paddingBottom: SPACING.xxl,
  },
  listHeaderStack: {
    width: '100%',
    marginBottom: SPACING.sm,
  },
  listFooter: {
    paddingTop: SPACING.md,
    alignItems: 'center',
  },
  listFooterMeta: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textMuted,
    textAlign: 'center',
  },
  columnStack: {
    width: '100%',
  },
  card: {
    gap: SPACING.md,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  sectionEyebrow: {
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
  manualLookupRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: SPACING.sm,
  },
  flexInput: {
    flex: 1,
    minWidth: 0,
  },
  lookupButton: {
    minHeight: 54,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: SPACING.lg,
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
  inlineActionRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  flexButton: {
    flex: 1,
  },
  alertHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs + 2,
    flex: 1,
  },
  queueCard: {
    gap: SPACING.sm,
    backgroundColor: COLORS.warningLight,
    borderColor: COLORS.warningBorder,
  },
  queueTitle: {
    ...TYPOGRAPHY.subheading,
    color: COLORS.warning,
  },
  queueMessage: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
  errorCard: {
    gap: SPACING.sm,
    backgroundColor: COLORS.dangerLight,
    borderColor: COLORS.dangerBorder,
  },
  errorTitle: {
    ...TYPOGRAPHY.subheading,
    color: COLORS.dangerDark,
  },
  errorMessage: {
    ...TYPOGRAPHY.caption,
    color: COLORS.dangerDeep,
  },
  iconCloseButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  scanNoticeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingHorizontal: SPACING.md + 2,
    paddingVertical: SPACING.md,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.successLight,
    borderWidth: 1,
    borderColor: COLORS.successBorder,
    ...CARD_SHADOW,
  },
  scanNoticeIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.successBorder,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  scanNoticeBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  scanNoticeEyebrow: {
    ...TYPOGRAPHY.overline,
    fontSize: 10,
    color: COLORS.successDark,
    letterSpacing: 1,
  },
  scanNoticeText: {
    ...TYPOGRAPHY.subheading,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  conflictCard: {
    gap: SPACING.sm,
    backgroundColor: COLORS.warningLight,
    borderColor: COLORS.warningBorder,
  },
  conflictTitle: {
    ...TYPOGRAPHY.subheading,
    color: COLORS.warning,
  },
  conflictMessage: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textPrimary,
  },
  feedbackCard: {
    gap: SPACING.xs + 2,
  },
  feedbackSuccess: {
    backgroundColor: COLORS.successLight,
    borderColor: COLORS.successBorder,
  },
  feedbackWarning: {
    backgroundColor: COLORS.warningLight,
    borderColor: COLORS.warningBorder,
  },
  feedbackError: {
    backgroundColor: COLORS.dangerLight,
    borderColor: COLORS.dangerBorder,
  },
  feedbackTitle: {
    ...TYPOGRAPHY.subheading,
    color: COLORS.textPrimary,
  },
  feedbackMessage: {
    ...TYPOGRAPHY.body,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  feedbackMeta: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
  pressed: {
    opacity: 0.78,
  },
});
