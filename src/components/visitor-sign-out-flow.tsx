import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  CARD_SHADOW,
  COLORS,
  RADIUS,
  SPACING,
  TYPOGRAPHY,
} from '../constants/theme';
import { useKioskLayout } from '../hooks/use-kiosk-layout';
import {
  createVisitorBadgeQr,
  findActiveVisit,
  signOutVisitor,
} from '../services/visitor-service';
import { useVisitorStore } from '../store/use-visitor-store';
import { VisitorVisit } from '../types/visitor';
import { formatDateTime } from '../utils/date-formatter';
import {
  formatVisitPurpose,
  parseVisitorQrCode,
} from '../utils/visitor-validation';
import { AppButton } from './app-button';
import { AppTextInput } from './app-text-input';
import { CustomCard } from './custom-card';
import { Icon } from './icon';
import { formatVisitType, VisitorInfoRows } from './visitor-info-rows';
import { VisitorKioskShell } from './visitor-kiosk-shell';
import { QrDemoTrigger, VisitorQrScannerCard } from './visitor-qr-scanner-card';

type Step = 'find' | 'confirm' | 'done';
type PhoneMode = 'scan' | 'manual';

const TOTAL_STEPS = 3;

const SIGN_OUT_GUIDE: readonly {
  step: string;
  title: string;
  subtitle: string;
}[] = [
  {
    step: '1',
    title: 'Show your visitor badge QR',
    subtitle: 'Hold your printed badge or invitation QR up to the camera.',
  },
  {
    step: '2',
    title: 'Or enter VIS-... / BK-... ID',
    subtitle: 'Look up by Pass ID, Booking Code, or registered mobile number.',
  },
  {
    step: '3',
    title: 'Confirm departure',
    subtitle: 'Verify your visit details and tap Confirm Sign Out.',
  },
];

/**
 * Visitor Sign Out flow:
 * Step 1: QR Badge / Pass Scanner + Unified Manual Lookup (VIS-... / BK-... / Phone) & Active List
 * Step 2: Confirm Sign Out
 * Step 3: Signed Out confirmation with timestamp
 */
export function VisitorSignOutFlow({ onExit }: { onExit: () => void }) {
  const { isTablet } = useKioskLayout();
  const [step, setStep] = useState<Step>('find');
  const [phoneMode, setPhoneMode] = useState<PhoneMode>('scan');
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [visit, setVisit] = useState<VisitorVisit | null>(null);

  const visits = useVisitorStore(state => state.visits);
  const searchActiveVisits = useVisitorStore(state => state.searchActiveVisits);

  const allActiveVisits = useMemo(
    () => visits.filter(item => item.status === 'CHECKED_IN'),
    [visits],
  );

  const activeVisits = useMemo(
    () => searchActiveVisits(query),
    // Recompute whenever store visits change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [query, visits, searchActiveVisits],
  );

  const demoQrTriggers = useMemo<QrDemoTrigger[]>(
    () =>
      allActiveVisits.slice(0, 3).map(item => ({
        id: item.passId,
        label: item.bookingCode
          ? `${item.passId} · ${item.bookingCode}`
          : `${item.passId} · ${item.fullName}`,
        accessibilityLabel: `Scan active QR ${item.passId}`,
        payload: createVisitorBadgeQr(item),
      })),
    [allActiveVisits],
  );

  const selectVisit = (candidate: VisitorVisit) => {
    setError(null);
    setVisit(candidate);
    setStep('confirm');
  };

  const resolveLookup = (rawValue: string, notFoundMessage: string) => {
    const result = findActiveVisit(rawValue);
    if (result.status === 'found') {
      selectVisit(result.visit);
      return;
    }
    setError(
      result.status === 'already_signed_out'
        ? 'This visitor has already signed out.'
        : notFoundMessage,
    );
  };

  const submitQuery = () => {
    resolveLookup(
      query,
      'No active visit found. Check your Pass ID (VIS-...), Booking Code (BK-...), or mobile number.',
    );
  };

  const handleScanQr = (rawQr: string) => {
    const decoded = parseVisitorQrCode(rawQr);
    if (!decoded) {
      setError(
        'QR code could not be recognised. Hold steady or use Manual Lookup.',
      );
      return;
    }
    resolveLookup(
      decoded,
      `No active on-site visit found for QR "${decoded}". Try Manual Lookup.`,
    );
  };

  const handleConfirmSignOut = () => {
    if (!visit) {
      return;
    }
    const updated = signOutVisitor(visit.passId);
    setVisit(
      updated ?? {
        ...visit,
        status: 'SIGNED_OUT',
        signedOutAt: Date.now(),
      },
    );
    setStep('done');
  };

  if (step === 'done' && visit) {
    return (
      <VisitorKioskShell
        key="done"
        title="You’re signed out"
        description={`Thank you for visiting ${visit.siteId}, ${visit.fullName}. Have a safe journey.`}
        progress={{ current: 3, total: TOTAL_STEPS, label: 'Signed Out' }}
        onBack={onExit}
        hideBack
        footer={
          <AppButton
            label="Done (Return to Hub)"
            icon="check"
            variant="glass"
            onPress={onExit}
          />
        }
      >
        <CustomCard style={[styles.doneCard, isTablet && styles.cardTablet]}>
          <View style={styles.doneIcon}>
            <Icon name="check" size={32} color={COLORS.white} strokeWidth={3} />
          </View>
          <Text style={styles.doneOverline}>Signed Out</Text>
          <Text style={styles.doneTitle}>{visit.fullName}</Text>
          <View style={styles.doneRows}>
            <VisitorInfoRows
              rows={[
                { label: 'Pass ID', value: visit.passId },
                ...(visit.bookingCode
                  ? [{ label: 'Booking Code', value: visit.bookingCode }]
                  : []),
                { label: 'Visit type', value: formatVisitType(visit) },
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
          <Text style={styles.doneText}>
            Please return any printed visitor badge to reception before leaving.
          </Text>
        </CustomCard>
      </VisitorKioskShell>
    );
  }

  if (step === 'confirm' && visit) {
    return (
      <VisitorKioskShell
        key="confirm"
        title="Confirm sign out"
        description={
          visit.visitType === 'group'
            ? `Signing out will check out all ${visit.groupSize} visitors in this group.`
            : 'Confirm that you are leaving the site now.'
        }
        progress={{ current: 2, total: TOTAL_STEPS, label: 'Confirm Sign Out' }}
        onBack={() => setStep('find')}
        footer={
          <AppButton
            label="Confirm Sign Out"
            icon="checkOut"
            variant="glass"
            onPress={handleConfirmSignOut}
          />
        }
      >
        <CustomCard style={[styles.confirmCard, isTablet && styles.cardTablet]}>
          <View style={styles.confirmHeader}>
            <View>
              <Text style={styles.confirmOverline}>Active Visit</Text>
              <Text style={styles.confirmName}>{visit.fullName}</Text>
            </View>
            <View style={styles.idPairRight}>
              <Text style={styles.passCodeText}>{visit.passId}</Text>
              {visit.bookingCode ? (
                <Text style={styles.bookingCodeSub}>{visit.bookingCode}</Text>
              ) : null}
            </View>
          </View>
          <VisitorInfoRows
            rows={[
              { label: 'Pass ID', value: visit.passId },
              ...(visit.bookingCode
                ? [{ label: 'Booking Code', value: visit.bookingCode }]
                : []),
              { label: 'Company', value: visit.company },
              { label: 'Host', value: visit.hostName },
              {
                label: 'Reason',
                value: formatVisitPurpose(visit.purpose, visit.customPurpose),
              },
              { label: 'Visit type', value: formatVisitType(visit) },
              { label: 'Checked in', value: formatDateTime(visit.checkedInAt) },
            ]}
          />
        </CustomCard>
      </VisitorKioskShell>
    );
  }

  const scannerSection = (
    <VisitorQrScannerCard
      eyebrow="QR BADGE / PASS SCANNER"
      frameTitle="Scan visitor badge or booking QR"
      fallbackText="Hardware camera unavailable in kiosk preview — tap an active QR below or use Manual Lookup."
      demoLabel="Dev / demo active QR scan triggers"
      demoTriggers={demoQrTriggers}
      emptyDemoMessage="No active visitors on site to scan yet."
      error={!isTablet && phoneMode === 'scan' ? error : null}
      onScan={handleScanQr}
      testID="signout-qr-scanner"
    />
  );

  const guideSection = (
    <CustomCard style={[styles.card, isTablet && styles.cardTablet]}>
      <Text style={styles.sectionEyebrow}>HOW TO SIGN OUT</Text>
      <View style={styles.guideList}>
        {SIGN_OUT_GUIDE.map(({ step: num, title, subtitle }) => (
          <View key={num} style={styles.guideRow}>
            <View style={styles.guideNumberCircle}>
              <Text style={styles.guideNumber}>{num}</Text>
            </View>
            <View style={styles.flex}>
              <Text style={styles.guideTitle}>{title}</Text>
              <Text style={styles.guideSubtitle}>{subtitle}</Text>
            </View>
          </View>
        ))}
      </View>
    </CustomCard>
  );

  const manualSection = (
    <View style={styles.manualColumn}>
      <CustomCard style={[styles.card, isTablet && styles.cardTablet]}>
        <Text style={styles.sectionEyebrow}>MANUAL LOOKUP</Text>
        <AppTextInput
          label="Pass ID (VIS-...), booking code (BK-...), or mobile"
          accessibilityLabel="Pass ID or mobile number"
          value={query}
          onChangeText={value => {
            setQuery(value);
            setError(null);
          }}
          error={error}
          helperText="Enter Pass ID (VIS-...), Booking Code (BK-...), name, or mobile number."
          placeholder="e.g. VIS-XXXXXX, BK-1001, or 077 123 4567"
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect={false}
          maxLength={40}
          onSubmitEditing={submitQuery}
        />
        {isTablet ? (
          <AppButton
            label="Find My Visit"
            icon="search"
            variant="glass"
            onPress={submitQuery}
            disabled={!query.trim()}
          />
        ) : null}
      </CustomCard>

      <View style={styles.listSection}>
        <Text style={styles.listHeading}>
          {query.trim()
            ? `Matching active visitors (${activeVisits.length})`
            : `Currently on site (${activeVisits.length})`}
        </Text>
        {activeVisits.length === 0 ? (
          <CustomCard style={[styles.emptyCard, isTablet && styles.cardTablet]}>
            <View style={styles.emptyIconBox}>
              <Icon name="usersRound" size={24} color={COLORS.textMuted} />
            </View>
            <Text style={styles.emptyTitle}>
              {query.trim()
                ? 'No matching active visits'
                : 'No active visitors on site'}
            </Text>
            <Text style={styles.emptyText}>
              {query.trim()
                ? 'Check the Pass ID (VIS-...), Booking Code (BK-...), or mobile number and try again.'
                : 'Checked-in visitors will appear here when ready to sign out.'}
            </Text>
          </CustomCard>
        ) : (
          <View style={styles.activeList}>
            {activeVisits.map(item => (
              <Pressable
                key={item.passId}
                accessibilityRole="button"
                accessibilityLabel={
                  item.bookingCode
                    ? `Sign out ${item.fullName}, pass ${item.passId}, booking ${item.bookingCode}`
                    : `Sign out ${item.fullName}, pass ${item.passId}`
                }
                onPress={() => selectVisit(item)}
                style={({ pressed }) => [
                  styles.activeRow,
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
                    {formatVisitType(item)} · In:{' '}
                    {formatDateTime(item.checkedInAt)}
                  </Text>
                </View>
                <Icon name="chevronRight" size={20} color={COLORS.primary} />
              </Pressable>
            ))}
          </View>
        )}
      </View>
    </View>
  );

  const phoneFooter =
    phoneMode === 'manual' ? (
      <AppButton
        label="Find My Visit"
        icon="search"
        variant="glass"
        onPress={submitQuery}
        disabled={!query.trim()}
      />
    ) : (
      <AppButton
        label="Use Manual Lookup"
        icon="search"
        variant="outline"
        onPress={() => setPhoneMode('manual')}
      />
    );

  return (
    <VisitorKioskShell
      key="find"
      title="Visitor sign out"
      description="Scan your visitor badge or booking QR, enter your VIS-... / BK-... ID, or select your active visit."
      progress={{ current: 1, total: TOTAL_STEPS, label: 'Find Active Visit' }}
      onBack={onExit}
      footer={isTablet ? undefined : phoneFooter}
    >
      {isTablet ? (
        <View style={styles.tabletSplit}>
          <View style={styles.tabletLeftColumn}>
            {scannerSection}
            {guideSection}
          </View>
          <View style={styles.tabletRightColumn}>{manualSection}</View>
        </View>
      ) : (
        <View style={styles.phoneStack}>
          <View style={styles.modeSwitcher} accessibilityRole="tablist">
            <Pressable
              accessibilityRole="tab"
              accessibilityLabel="Scan QR"
              accessibilityState={{ selected: phoneMode === 'scan' }}
              onPress={() => setPhoneMode('scan')}
              style={[
                styles.modeTab,
                phoneMode === 'scan' && styles.modeTabActive,
              ]}
            >
              <Icon
                name="qr"
                size={16}
                color={phoneMode === 'scan' ? COLORS.white : COLORS.brandNavy}
              />
              <Text
                style={[
                  styles.modeTabText,
                  phoneMode === 'scan' && styles.modeTabTextActive,
                ]}
              >
                Scan QR
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="tab"
              accessibilityLabel="Manual Lookup"
              accessibilityState={{ selected: phoneMode === 'manual' }}
              onPress={() => setPhoneMode('manual')}
              style={[
                styles.modeTab,
                phoneMode === 'manual' && styles.modeTabActive,
              ]}
            >
              <Icon
                name="search"
                size={16}
                color={phoneMode === 'manual' ? COLORS.white : COLORS.brandNavy}
              />
              <Text
                style={[
                  styles.modeTabText,
                  phoneMode === 'manual' && styles.modeTabTextActive,
                ]}
              >
                Manual Lookup
              </Text>
            </Pressable>
          </View>

          {phoneMode === 'scan' ? (
            <>
              {scannerSection}
              {guideSection}
            </>
          ) : (
            manualSection
          )}
        </View>
      )}
    </VisitorKioskShell>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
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
    minHeight: 44,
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
    padding: SPACING.xl,
    borderRadius: RADIUS.xl,
  },
  sectionEyebrow: {
    ...TYPOGRAPHY.overline,
    color: COLORS.primary,
    letterSpacing: 1.2,
  },
  guideList: {
    gap: SPACING.md,
  },
  guideRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
  },
  guideNumberCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guideNumber: {
    ...TYPOGRAPHY.label,
    color: COLORS.primary,
    fontWeight: '700',
  },
  guideTitle: {
    ...TYPOGRAPHY.subheading,
    fontSize: 14,
    color: COLORS.brandNavy,
  },
  guideSubtitle: {
    ...TYPOGRAPHY.caption,
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.textSecondary,
  },
  manualColumn: {
    gap: SPACING.lg,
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
    paddingVertical: SPACING.xl + 4,
  },
  doneIcon: {
    width: 68,
    height: 68,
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
  doneRows: {
    width: '100%',
  },
  doneText: {
    ...TYPOGRAPHY.body,
    fontSize: 14,
    textAlign: 'center',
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
    minHeight: 76,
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
    paddingVertical: SPACING.lg + 2,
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
