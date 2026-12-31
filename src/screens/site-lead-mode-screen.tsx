import React, { useCallback, useRef } from 'react';
import {
  ActivityIndicator,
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
import {
  formatSiteLeadStatusLabel,
  getSiteLeadStatusColor,
  SiteLeadWorkerSummaryCard,
} from '../components/site-lead-worker-summary-card';
import { VisitorQrScannerCard } from '../components/visitor-qr-scanner-card';
import { APP_CONFIG } from '../constants/config';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { useSiteLeadCheckIn } from '../hooks/use-site-lead-check-in';
import { useTabletLandscapeLock } from '../hooks/use-tablet-landscape-lock';
import { useTabletLayout } from '../hooks/use-tablet-layout';
import {
  SiteLeadWorkerCandidate,
  SiteLeadWorkerSearchAdapter,
} from '../types/site-lead';
import { formatTime } from '../utils/date-formatter';

interface SiteLeadModeScreenProps {
  onBack?: () => void;
  gateId?: string;
  pageSize?: number;
  searchAdapter?: SiteLeadWorkerSearchAdapter;
}

export function SiteLeadModeScreen({
  onBack,
  gateId,
  pageSize,
  searchAdapter,
}: SiteLeadModeScreenProps) {
  useTabletLandscapeLock(true);

  const {
    isTablet,
    maxContentWidth,
    horizontalPadding,
    sectionGap,
    minTouchTarget,
  } = useTabletLayout();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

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
    totalMatches,
    hasMore,
    isSearching,
    searchError,
    loadMore,
    retrySearch,
    selectedWorker,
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
    searchAdapter,
  });

  const handleManualFallback = useCallback(() => {
    clearScanError();
    if (!isTablet) {
      scrollRef.current?.scrollToEnd({ animated: true });
    }
  }, [clearScanError, isTablet]);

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

  const renderCandidateRow = (worker: SiteLeadWorkerCandidate) => {
    const isSelected = selectedWorker?.workerId === worker.workerId;
    const statusLabel = formatSiteLeadStatusLabel(worker.attendanceStatus);
    const statusColor = getSiteLeadStatusColor(worker.attendanceStatus);

    return (
      <Pressable
        key={worker.workerId}
        accessibilityRole="button"
        accessibilityState={{ selected: isSelected }}
        accessibilityLabel={`Select ${worker.name}, ${worker.workerId}, ${worker.role}, status ${statusLabel}`}
        onPress={() => selectWorker(worker)}
        style={({ pressed }) => [
          styles.candidateRow,
          { minHeight: minTouchTarget },
          isSelected && styles.candidateRowSelected,
          pressed && styles.pressed,
        ]}
      >
        <View style={styles.candidateInfo}>
          <Text style={styles.candidateName} numberOfLines={1}>
            {worker.name}
          </Text>
          <Text style={styles.candidateMeta} numberOfLines={1}>
            {worker.workerId} · {worker.badgeId} · {worker.role}
          </Text>
        </View>
        <View style={styles.candidateRight}>
          <Text style={[styles.statusText, { color: statusColor }]}>
            {statusLabel}
          </Text>
          <Icon name="chevronRight" size={16} color={COLORS.textMuted} />
        </View>
      </Pressable>
    );
  };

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

  const searchSection = (
    <CustomCard style={styles.card} testID="site-lead-search-card">
      <View style={styles.cardHeaderRow}>
        <Text style={styles.sectionEyebrow}>
          WORKER SEARCH ({totalMatches})
        </Text>
        {query.trim().length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            onPress={clearQuery}
            style={({ pressed }) => [
              styles.inlineLink,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.inlineLinkText}>Clear</Text>
          </Pressable>
        ) : null}
      </View>

      <AppTextInput
        label="Search worker"
        placeholder="Name, worker ID, badge, or role"
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
        autoCorrect={false}
        testID="site-lead-search-input"
      />

      {searchError ? (
        <View style={styles.emptyState} testID="site-lead-search-error">
          <Icon name="alertTriangle" size={24} color={COLORS.dangerDark} />
          <Text style={styles.emptyTitle}>Search failed</Text>
          <Text style={styles.emptySubtitle}>{searchError}</Text>
          <AppButton
            label="Retry Search"
            variant="outline"
            size="sm"
            onPress={retrySearch}
          />
        </View>
      ) : isSearching && filteredCandidates.length === 0 ? (
        <View style={styles.emptyState} testID="site-lead-search-loading">
          <ActivityIndicator color={COLORS.primary} />
          <Text style={styles.emptySubtitle}>Searching workers…</Text>
        </View>
      ) : filteredCandidates.length > 0 ? (
        <View style={styles.candidateList}>
          {filteredCandidates.map(renderCandidateRow)}
          {hasMore ? (
            <AppButton
              label="Load more workers"
              variant="outline"
              size="sm"
              loading={isSearching}
              onPress={loadMore}
            />
          ) : null}
        </View>
      ) : (
        <View style={styles.emptyState} testID="site-lead-search-empty">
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
        </View>
      )}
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

      <SiteLeadWorkerSummaryCard
        worker={selectedWorker}
        gateId={activeGateId}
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
              onPress={clearFeedback}
              style={({ pressed }) => [
                styles.inlineLink,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.inlineLinkText}>Dismiss</Text>
            </Pressable>
          </View>
          <Text style={styles.feedbackMessage}>{feedback.message}</Text>
          <Text style={styles.feedbackMeta}>
            {feedback.gateId} · {formatTime(feedback.timestamp)}
          </Text>
        </CustomCard>
      ) : null}
    </View>
  );

  return (
    <ScrollView
      ref={scrollRef}
      style={styles.container}
      contentContainerStyle={[
        styles.content,
        {
          paddingHorizontal: horizontalPadding,
          gap: sectionGap,
        },
      ]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <View
        style={[
          styles.inner,
          isTablet && styles.innerTablet,
          isTablet && { maxWidth: maxContentWidth },
          { gap: sectionGap },
        ]}
      >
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

        {isTablet ? (
          <View
            style={[styles.tabletGrid, { gap: sectionGap }]}
            testID="site-lead-tablet-grid"
          >
            <View style={[styles.tabletColumn, { gap: sectionGap }]}>
              {scannerSection}
              {searchSection}
            </View>
            <View style={[styles.tabletColumn, { gap: sectionGap }]}>
              {statusAndActionsSection}
            </View>
          </View>
        ) : (
          <View
            style={[styles.phoneStack, { gap: sectionGap }]}
            testID="site-lead-phone-stack"
          >
            {scannerSection}
            {statusAndActionsSection}
            {searchSection}
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.xxl,
  },
  inner: {
    width: '100%',
  },
  innerTablet: {
    alignSelf: 'center',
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
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  tabletColumn: {
    flex: 1,
    minWidth: 0,
  },
  phoneStack: {
    width: '100%',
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
  candidateList: {
    gap: SPACING.xs + 2,
  },
  candidateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  candidateRowSelected: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primaryLight,
  },
  candidateInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  candidateName: {
    ...TYPOGRAPHY.subheading,
    color: COLORS.textPrimary,
  },
  candidateMeta: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
  candidateRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  statusText: {
    ...TYPOGRAPHY.label,
    fontWeight: '700',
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
