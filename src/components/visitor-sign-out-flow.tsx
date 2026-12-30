import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  CARD_SHADOW,
  COLORS,
  RADIUS,
  SPACING,
  TYPOGRAPHY,
} from '../constants/theme';
import { useKioskCameraPermission } from '../hooks/use-kiosk-camera-permission';
import { useQuickSignOut } from '../hooks/use-quick-sign-out';
import { useTabletLandscapeLock } from '../hooks/use-tablet-landscape-lock';
import { useTabletLayout } from '../hooks/use-tablet-layout';
import { QuickSignOutLookupErrorCode, VisitorVisit } from '../types/visitor';
import { formatDateTime } from '../utils/date-formatter';
import { formatVisitPurpose } from '../utils/visitor-validation';
import { AppButton } from './app-button';
import { AppTextInput } from './app-text-input';
import { CustomCard } from './custom-card';
import { Icon } from './icon';
import { formatVisitType, VisitorInfoRows } from './visitor-info-rows';
import { VisitorKioskShell } from './visitor-kiosk-shell';
import { VisitorNotice } from './visitor-notice';
import { VisitorQrScannerCard } from './visitor-qr-scanner-card';

const TOTAL_STEPS = 3;

const ERROR_TITLES: Record<QuickSignOutLookupErrorCode, string> = {
  INVALID_FORMAT: 'Unrecognised QR or Reference ID',
  NOT_FOUND: 'Active Visit Not Found',
  ALREADY_SIGNED_OUT: 'Already Signed Out',
};

function formatSiteAndZone(visit: VisitorVisit): string {
  return visit.zoneName ? `${visit.siteId} · ${visit.zoneName}` : visit.siteId;
}

/**
 * Quick Sign-Out screen component (purely presentational).
 * All scan validation, unified VIS-/BK- lookup, offline queueing, and
 * auto-reset timers live in `useQuickSignOut` and `visitor-sign-out-service.ts`.
 */
export function VisitorSignOutFlow({ onExit }: { onExit: () => void }) {
  useTabletLandscapeLock(true);
  const { isTablet, minTouchTarget } = useTabletLayout();
  const cameraPermission = useKioskCameraPermission();
  const signOut = useQuickSignOut(onExit);

  // Stage 3: "Visit Closed / Thank You" confirmation with 5s auto-reset
  if (signOut.stage === 'closed' && signOut.selectedVisit) {
    const visit = signOut.selectedVisit;
    const isQueuedOffline = signOut.closedResult?.syncStatus === 'PENDING_SYNC';

    return (
      <VisitorKioskShell
        key="closed"
        title="Visit Closed"
        description={`Thank you for visiting ${visit.siteId}, ${visit.fullName}. Have a safe journey.`}
        progress={{ current: 3, total: TOTAL_STEPS, label: 'Visit Closed' }}
        onBack={signOut.returnToKioskHome}
        hideBack
        footer={
          <AppButton
            label="Done (Return to Hub)"
            icon="check"
            variant="glass"
            onPress={signOut.returnToKioskHome}
          />
        }
      >
        <CustomCard style={[styles.doneCard, isTablet && styles.cardTablet]}>
          <View style={styles.doneIcon}>
            <Icon name="check" size={30} color={COLORS.white} strokeWidth={3} />
          </View>
          <Text style={styles.doneOverline}>Thank You</Text>
          <Text style={styles.doneTitle}>{visit.fullName}</Text>

          {isQueuedOffline ? (
            <View style={styles.fullWidth} testID="signout-offline-queued">
              <VisitorNotice message="Offline mode: departure recorded locally and queued to sync automatically once reconnected." />
            </View>
          ) : null}

          <View style={styles.fullWidth}>
            <VisitorInfoRows
              rows={[
                { label: 'Pass ID', value: visit.passId },
                ...(visit.bookingCode
                  ? [{ label: 'Booking Code', value: visit.bookingCode }]
                  : []),
                { label: 'Site / Zone', value: formatSiteAndZone(visit) },
                { label: 'Host', value: visit.hostName },
                {
                  label: 'Checked in',
                  value: formatDateTime(visit.checkedInAt),
                },
                {
                  label: 'Signed out',
                  value: formatDateTime(visit.signedOutAt ?? Date.now()),
                },
              ]}
            />
          </View>

          <Text
            accessibilityLiveRegion="polite"
            style={styles.countdownText}
            testID="signout-reset-countdown"
          >
            Returning to kiosk home in {signOut.secondsUntilReset}{' '}
            {signOut.secondsUntilReset === 1 ? 'second' : 'seconds'}
          </Text>
        </CustomCard>
      </VisitorKioskShell>
    );
  }

  // Phone Stage 2: Focused single-column confirmation view with sticky bottom CTA
  if (!isTablet && signOut.stage === 'confirm' && signOut.selectedVisit) {
    const visit = signOut.selectedVisit;
    return (
      <VisitorKioskShell
        key="confirm-phone"
        title="Confirm sign-out"
        description={
          visit.visitType === 'group'
            ? `Signing out will check out all ${visit.groupSize} visitors in this group.`
            : 'Review your active visit details and confirm departure.'
        }
        progress={{ current: 2, total: TOTAL_STEPS, label: 'Confirm Sign-Out' }}
        onBack={signOut.goBackToLookup}
        footer={
          <AppButton
            label="Confirm Sign-Out"
            icon="checkOut"
            variant="glass"
            onPress={signOut.confirmSignOut}
          />
        }
      >
        <VisitorSummaryCard
          visit={visit}
          isOffline={!signOut.isOnline}
          isTablet={false}
        />
      </VisitorKioskShell>
    );
  }

  const scannerCard = (
    <VisitorQrScannerCard
      eyebrow="QR BADGE / PASS SCANNER"
      frameTitle="Scan visitor badge or booking QR"
      fallbackText="Hardware camera unavailable in kiosk preview — tap an active QR below or use Manual Lookup."
      demoLabel="Active QR scan triggers"
      demoTriggers={signOut.demoQrTriggers}
      emptyDemoMessage="No active visitors on site to scan yet."
      permissionStatus={cameraPermission.status}
      onRequestPermission={() => {
        cameraPermission.requestPermission().catch(() => undefined);
      }}
      onOpenSettings={() => {
        cameraPermission.openSettings().catch(() => undefined);
      }}
      onManualFallback={signOut.switchToManualFallback}
      onScan={signOut.handleScanQr}
      testID="signout-qr-scanner"
    />
  );

  const manualInputCard = (
    <CustomCard style={[styles.card, isTablet && styles.cardTablet]}>
      <Text style={styles.sectionEyebrow}>MANUAL LOOKUP (VIS- / BK-)</Text>
      <AppTextInput
        label="Pass ID (VIS-...), booking code (BK-...), or mobile"
        accessibilityLabel="Pass ID or mobile number"
        value={signOut.query}
        onChangeText={signOut.updateQuery}
        error={!isTablet ? signOut.lookupError?.message : null}
        helperText="Enter a VIS-... Pass ID, BK-... Booking Code, or mobile number."
        placeholder="e.g. VIS-XXXXXX, BK-1001, or 077 123 4567"
        autoCapitalize="characters"
        autoComplete="off"
        autoCorrect={false}
        maxLength={40}
        onSubmitEditing={signOut.handleSubmitManual}
      />
      {isTablet ? (
        <AppButton
          label="Find My Visit"
          icon="search"
          variant="glass"
          onPress={signOut.handleSubmitManual}
          disabled={!signOut.query.trim()}
        />
      ) : null}
    </CustomCard>
  );

  const errorCard = signOut.lookupError ? (
    <CustomCard
      style={[styles.errorCard, isTablet && styles.cardTablet]}
      testID="signout-error-card"
    >
      <View style={styles.errorHeader}>
        <View style={styles.errorIconBox}>
          <Icon name="alertTriangle" size={20} color={COLORS.danger} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.errorTitle}>
            {ERROR_TITLES[signOut.lookupError.code]}
          </Text>
          <Text style={styles.errorMessage}>{signOut.lookupError.message}</Text>
        </View>
      </View>
      <View style={styles.errorActions}>
        <AppButton
          label="Try Again"
          icon="refresh"
          variant="outline"
          size="md"
          onPress={signOut.retryLookup}
          style={styles.flex}
        />
        {!isTablet && signOut.phoneMode === 'scan' ? (
          <AppButton
            label="Manual Lookup"
            icon="search"
            variant="primary"
            size="md"
            onPress={signOut.switchToManualFallback}
            style={styles.flex}
          />
        ) : null}
      </View>
    </CustomCard>
  ) : null;

  const activeListSection = (
    <View style={styles.listSection}>
      <Text style={styles.listHeading}>
        {signOut.query.trim()
          ? `Matching active visitors (${signOut.activeVisits.length})`
          : `Currently on site (${signOut.activeVisits.length})`}
      </Text>
      {signOut.activeVisits.length === 0 ? (
        <CustomCard style={[styles.emptyCard, isTablet && styles.cardTablet]}>
          <View style={styles.emptyIconBox}>
            <Icon name="usersRound" size={24} color={COLORS.textMuted} />
          </View>
          <Text style={styles.emptyTitle}>
            {signOut.query.trim()
              ? 'No matching active visits'
              : 'No active visitors on site'}
          </Text>
          <Text style={styles.emptyText}>
            {signOut.query.trim()
              ? 'Check your VIS-... Pass ID, BK-... Booking Code, or mobile number and try again.'
              : 'Checked-in visitors will appear here when ready to sign out.'}
          </Text>
        </CustomCard>
      ) : (
        <View style={styles.activeList}>
          {signOut.activeVisits.map(item => (
            <Pressable
              key={item.passId}
              accessibilityRole="button"
              accessibilityLabel={
                item.bookingCode
                  ? `Sign out ${item.fullName}, pass ${item.passId}, booking ${item.bookingCode}`
                  : `Sign out ${item.fullName}, pass ${item.passId}`
              }
              onPress={() => signOut.selectVisit(item)}
              style={({ pressed }) => [
                styles.activeRow,
                { minHeight: Math.max(72, minTouchTarget) },
                isTablet && styles.activeRowTablet,
                pressed && styles.pressed,
              ]}
            >
              <View style={styles.activeMain}>
                <View style={styles.activeTitleRow}>
                  <Text style={styles.activeName}>{item.fullName}</Text>
                  <View style={styles.idRow}>
                    <Text style={styles.passCodeText}>{item.passId}</Text>
                    {item.bookingCode ? (
                      <Text style={styles.bookingCodeSub}>
                        {item.bookingCode}
                      </Text>
                    ) : null}
                  </View>
                </View>
                <Text style={styles.activeMeta}>
                  {item.company} · Host: {item.hostName}
                </Text>
                <Text style={styles.activeSub}>
                  {formatSiteAndZone(item)} · In:{' '}
                  {formatDateTime(item.checkedInAt)}
                </Text>
              </View>
              <Icon name="chevronRight" size={20} color={COLORS.primary} />
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );

  // Tablet Right Panel: live confirmed visitor summary OR error card OR active list
  const tabletRightPanel =
    signOut.stage === 'confirm' && signOut.selectedVisit ? (
      <View style={styles.tabletConfirmColumn}>
        <VisitorSummaryCard
          visit={signOut.selectedVisit}
          isOffline={!signOut.isOnline}
          isTablet
        />
        <View style={styles.tabletConfirmActions}>
          <AppButton
            label="Change Visitor"
            variant="outline"
            onPress={signOut.goBackToLookup}
            style={styles.flex}
          />
          <AppButton
            label="Confirm Sign-Out"
            icon="checkOut"
            variant="glass"
            onPress={signOut.confirmSignOut}
            style={styles.flex}
          />
        </View>
      </View>
    ) : (
      <View style={styles.tabletRightStack}>
        {!signOut.isOnline ? (
          <VisitorNotice message="Offline mode active: sign-outs will be saved locally and synced automatically once online." />
        ) : null}
        {errorCard}
        {activeListSection}
      </View>
    );

  const phoneFooter =
    signOut.phoneMode === 'manual' ? (
      <AppButton
        label="Find My Visit"
        icon="search"
        variant="glass"
        onPress={signOut.handleSubmitManual}
        disabled={!signOut.query.trim()}
      />
    ) : (
      <AppButton
        label="Use Manual Lookup"
        icon="search"
        variant="outline"
        onPress={signOut.switchToManualFallback}
      />
    );

  const progress =
    isTablet && signOut.stage === 'confirm'
      ? { current: 2, total: TOTAL_STEPS, label: 'Confirm Sign-Out' }
      : { current: 1, total: TOTAL_STEPS, label: 'Quick Sign-Out' };

  return (
    <VisitorKioskShell
      key="quick-sign-out"
      title="Quick visitor sign-out"
      description="Scan your visitor QR badge or enter your VIS- / BK- reference ID to record departure."
      progress={progress}
      onBack={signOut.stage === 'confirm' ? signOut.goBackToLookup : onExit}
      footer={isTablet ? undefined : phoneFooter}
    >
      {isTablet ? (
        <View style={styles.tabletSplit} testID="signout-tablet-split">
          <View style={styles.tabletLeftColumn}>
            {scannerCard}
            {manualInputCard}
          </View>
          <View style={styles.tabletRightColumn}>{tabletRightPanel}</View>
        </View>
      ) : (
        <View style={styles.phoneStack}>
          {!signOut.isOnline ? (
            <VisitorNotice message="Offline mode active: sign-outs will be saved locally and synced automatically once online." />
          ) : null}

          <View style={styles.modeSwitcher} accessibilityRole="tablist">
            <Pressable
              accessibilityRole="tab"
              accessibilityLabel="Scan QR"
              accessibilityState={{ selected: signOut.phoneMode === 'scan' }}
              onPress={() => signOut.setPhoneMode('scan')}
              style={[
                styles.modeTab,
                { minHeight: minTouchTarget },
                signOut.phoneMode === 'scan' && styles.modeTabActive,
              ]}
            >
              <Icon
                name="qr"
                size={16}
                color={
                  signOut.phoneMode === 'scan' ? COLORS.white : COLORS.brandNavy
                }
              />
              <Text
                style={[
                  styles.modeTabText,
                  signOut.phoneMode === 'scan' && styles.modeTabTextActive,
                ]}
              >
                Scan QR
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="tab"
              accessibilityLabel="Manual Lookup"
              accessibilityState={{ selected: signOut.phoneMode === 'manual' }}
              onPress={() => signOut.setPhoneMode('manual')}
              style={[
                styles.modeTab,
                { minHeight: minTouchTarget },
                signOut.phoneMode === 'manual' && styles.modeTabActive,
              ]}
            >
              <Icon
                name="search"
                size={16}
                color={
                  signOut.phoneMode === 'manual'
                    ? COLORS.white
                    : COLORS.brandNavy
                }
              />
              <Text
                style={[
                  styles.modeTabText,
                  signOut.phoneMode === 'manual' && styles.modeTabTextActive,
                ]}
              >
                Manual Lookup
              </Text>
            </Pressable>
          </View>

          {signOut.phoneMode === 'scan' ? (
            <>
              {scannerCard}
              {errorCard}
            </>
          ) : (
            <>
              {manualInputCard}
              {errorCard}
              {activeListSection}
            </>
          )}
        </View>
      )}
    </VisitorKioskShell>
  );
}

interface VisitorSummaryCardProps {
  visit: VisitorVisit;
  isOffline: boolean;
  isTablet: boolean;
}

function VisitorSummaryCard({
  visit,
  isOffline,
  isTablet,
}: VisitorSummaryCardProps) {
  return (
    <CustomCard
      style={[styles.confirmCard, isTablet && styles.cardTablet]}
      testID="signout-visitor-summary"
    >
      <View style={styles.confirmHeader}>
        <View style={styles.flex}>
          <Text style={styles.confirmOverline}>Active Visit Found</Text>
          <Text style={styles.confirmName}>{visit.fullName}</Text>
        </View>
        <View style={styles.idPairRight}>
          <Text style={styles.passCodeText}>{visit.passId}</Text>
          {visit.bookingCode ? (
            <Text style={styles.bookingCodeSub}>{visit.bookingCode}</Text>
          ) : null}
        </View>
      </View>

      {isOffline ? (
        <VisitorNotice message="Currently offline: sign-out will be saved locally and queued for sync." />
      ) : null}

      <VisitorInfoRows
        rows={[
          { label: 'Host', value: visit.hostName },
          { label: 'Site / Zone', value: formatSiteAndZone(visit) },
          { label: 'Check-in time', value: formatDateTime(visit.checkedInAt) },
          { label: 'Company', value: visit.company },
          {
            label: 'Reason',
            value: formatVisitPurpose(visit.purpose, visit.customPurpose),
          },
          { label: 'Visit type', value: formatVisitType(visit) },
        ]}
      />
    </CustomCard>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  fullWidth: {
    width: '100%',
  },
  tabletSplit: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.xl,
  },
  tabletLeftColumn: {
    flex: 5,
    gap: SPACING.lg,
  },
  tabletRightColumn: {
    flex: 6,
  },
  tabletRightStack: {
    gap: SPACING.lg,
  },
  tabletConfirmColumn: {
    gap: SPACING.lg,
  },
  tabletConfirmActions: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  phoneStack: {
    gap: SPACING.lg,
  },
  modeSwitcher: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 4,
    gap: 4,
  },
  modeTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: RADIUS.sm + 2,
  },
  modeTabActive: {
    backgroundColor: COLORS.brandNavy,
  },
  modeTabText: {
    ...TYPOGRAPHY.label,
    color: COLORS.brandNavy,
    fontWeight: '700',
  },
  modeTabTextActive: {
    color: COLORS.white,
  },
  card: {
    gap: SPACING.md,
  },
  cardTablet: {
    padding: SPACING.lg + 4,
    borderRadius: RADIUS.xl,
  },
  sectionEyebrow: {
    ...TYPOGRAPHY.overline,
    color: COLORS.primary,
    letterSpacing: 1.2,
  },
  errorCard: {
    gap: SPACING.md,
    borderColor: COLORS.dangerBorder,
    backgroundColor: COLORS.dangerLight,
  },
  errorHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
  },
  errorIconBox: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.dangerBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorTitle: {
    ...TYPOGRAPHY.subheading,
    color: COLORS.dangerDeep,
  },
  errorMessage: {
    ...TYPOGRAPHY.caption,
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.dangerDark,
    marginTop: 2,
  },
  errorActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  confirmCard: {
    gap: SPACING.sm,
  },
  confirmHeader: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    paddingBottom: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  confirmOverline: {
    ...TYPOGRAPHY.overline,
    color: COLORS.success,
    marginBottom: 2,
  },
  confirmName: {
    ...TYPOGRAPHY.title,
    color: COLORS.brandNavy,
  },
  idPairRight: {
    alignItems: 'flex-end',
    gap: 2,
  },
  idRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  passCodeText: {
    ...TYPOGRAPHY.mono,
    color: COLORS.successDark,
    letterSpacing: 0.4,
  },
  bookingCodeSub: {
    ...TYPOGRAPHY.mono,
    fontSize: 12,
    color: COLORS.primary,
    letterSpacing: 0.3,
  },
  doneCard: {
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.xl,
  },
  doneIcon: {
    width: 64,
    height: 64,
    borderRadius: RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.success,
  },
  doneOverline: {
    ...TYPOGRAPHY.overline,
    color: COLORS.success,
    letterSpacing: 1.2,
  },
  doneTitle: {
    ...TYPOGRAPHY.title,
    color: COLORS.brandNavy,
  },
  countdownText: {
    ...TYPOGRAPHY.label,
    color: COLORS.textMuted,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  listSection: {
    gap: SPACING.sm + 2,
  },
  listHeading: {
    ...TYPOGRAPHY.overline,
    color: COLORS.textSecondary,
    paddingHorizontal: SPACING.xs,
  },
  activeList: {
    gap: SPACING.sm + 2,
  },
  activeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
    padding: SPACING.lg,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...CARD_SHADOW,
  },
  activeRowTablet: {
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.md + 4,
    borderRadius: RADIUS.xl,
  },
  activeMain: {
    flex: 1,
    gap: 3,
  },
  activeTitleRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  activeName: {
    ...TYPOGRAPHY.heading,
    color: COLORS.brandNavy,
  },
  activeMeta: {
    ...TYPOGRAPHY.label,
    color: COLORS.textSecondary,
  },
  activeSub: {
    ...TYPOGRAPHY.caption,
  },
  emptyCard: {
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.xl + 4,
  },
  emptyIconBox: {
    width: 48,
    height: 48,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    ...TYPOGRAPHY.subheading,
    color: COLORS.brandNavy,
  },
  emptyText: {
    ...TYPOGRAPHY.body,
    fontSize: 14,
    textAlign: 'center',
    maxWidth: 360,
  },
  pressed: {
    opacity: 0.8,
    transform: [{ scale: 0.99 }],
  },
});
