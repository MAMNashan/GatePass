import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  CARD_SHADOW,
  COLORS,
  RADIUS,
  SPACING,
  TYPOGRAPHY,
} from '../constants/theme';
import { PRE_REGISTERED_SCAN_GUIDE } from '../constants/visitor-config';
import { useKioskLayout } from '../hooks/use-kiosk-layout';
import { PreRegisteredVisit } from '../types/visitor';
import { AppButton } from './app-button';
import { AppTextInput } from './app-text-input';
import { CustomCard } from './custom-card';
import { Icon } from './icon';
import { formatVisitType } from './visitor-info-rows';
import { VisitorKioskShell, VisitorStepProgress } from './visitor-kiosk-shell';
import { QrDemoTrigger, VisitorQrScannerCard } from './visitor-qr-scanner-card';

type PhoneMode = 'scan' | 'manual';

const PREREG_DEMO_TRIGGERS: readonly QrDemoTrigger[] = [
  {
    id: 'BK-1001',
    label: 'BK-1001 · Individual',
    accessibilityLabel: 'Scan sample QR BK-1001',
    payload: JSON.stringify({
      type: 'PRE_REGISTERED',
      bookingCode: 'BK-1001',
    }),
  },
  {
    id: 'BK-1002',
    label: 'BK-1002 · Group (4)',
    accessibilityLabel: 'Scan sample QR BK-1002',
    payload: JSON.stringify({
      type: 'PRE_REGISTERED',
      bookingCode: 'BK-1002',
    }),
  },
];

interface PreRegisteredScanStepProps {
  progress: VisitorStepProgress;
  query: string;
  onChangeQuery: (value: string) => void;
  error: string | null;
  matchingBookings: readonly PreRegisteredVisit[];
  onScanQr: (rawQr: string) => void;
  onSubmitLookup: () => void;
  onSelectBooking: (booking: PreRegisteredVisit) => void;
  onBack: () => void;
}

export function PreRegisteredScanStep({
  progress,
  query,
  onChangeQuery,
  error,
  matchingBookings,
  onScanQr,
  onSubmitLookup,
  onSelectBooking,
  onBack,
}: PreRegisteredScanStepProps) {
  const { isTablet } = useKioskLayout();
  const [phoneMode, setPhoneMode] = useState<PhoneMode>('scan');

  const scannerSection = (
    <VisitorQrScannerCard
      eyebrow="QR INVITATION SCANNER"
      frameTitle="Position invitation QR in frame"
      fallbackText="Hardware camera unavailable in kiosk preview — tap a sample QR below or use Manual Lookup."
      demoTriggers={PREREG_DEMO_TRIGGERS}
      error={!isTablet && phoneMode === 'scan' ? error : null}
      onScan={onScanQr}
      testID="prereg-qr-scanner"
    />
  );

  const guideSection = (
    <CustomCard style={[styles.card, isTablet && styles.cardTablet]}>
      <Text style={styles.sectionEyebrow}>HOW TO CHECK IN</Text>
      <View style={styles.guideList}>
        {PRE_REGISTERED_SCAN_GUIDE.map(({ step, title, subtitle }) => (
          <View key={step} style={styles.guideRow}>
            <View style={styles.guideNumberCircle}>
              <Text style={styles.guideNumber}>{step}</Text>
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

  const manualLookupSection = (
    <View style={styles.manualColumn}>
      <CustomCard style={[styles.card, isTablet && styles.cardTablet]}>
        <Text style={styles.sectionEyebrow}>MANUAL LOOKUP</Text>
        <AppTextInput
          label="Booking code (BK-...), Pass ID (VIS-...), name, or phone"
          accessibilityLabel="Booking code, phone, email, or name"
          value={query}
          onChangeText={onChangeQuery}
          error={error}
          helperText="Supports BK-1001, BK-1002, BK-1003, or a linked VIS-... Pass ID."
          placeholder="e.g. BK-1001, VIS-XXXXXX, Daniel Wong, or 070 111 2233"
          autoCapitalize="none"
          autoComplete="off"
          autoCorrect={false}
          maxLength={80}
          onSubmitEditing={onSubmitLookup}
        />
        {isTablet ? (
          <AppButton
            label="Find Booking"
            icon="search"
            variant="glass"
            onPress={onSubmitLookup}
            disabled={!query.trim()}
          />
        ) : null}
      </CustomCard>

      <View style={styles.listSection}>
        <Text style={styles.listHeading}>
          {query.trim()
            ? `Matching pre-registrations (${matchingBookings.length})`
            : `Expected today (${matchingBookings.length})`}
        </Text>
        {matchingBookings.length === 0 ? (
          <CustomCard style={[styles.emptyCard, isTablet && styles.cardTablet]}>
            <View style={styles.emptyIconBox}>
              <Icon name="calendarCheck" size={22} color={COLORS.textMuted} />
            </View>
            <Text style={styles.emptyTitle}>
              {query.trim()
                ? 'No matching pre-registrations'
                : 'All bookings checked in'}
            </Text>
            <Text style={styles.emptyText}>
              {query.trim()
                ? 'Try another booking code (BK-...), Pass ID (VIS-...), name, or registered phone number.'
                : 'Every pre-registered visitor scheduled for today has checked in.'}
            </Text>
          </CustomCard>
        ) : (
          <View style={styles.bookingList}>
            {matchingBookings.map(item => (
              <Pressable
                key={item.bookingCode}
                accessibilityRole="button"
                accessibilityLabel={`Select booking ${item.bookingCode} for ${item.fullName}`}
                onPress={() => onSelectBooking(item)}
                style={({ pressed }) => [
                  styles.bookingRow,
                  pressed && styles.pressed,
                ]}
              >
                <View style={styles.bookingMain}>
                  <View style={styles.bookingTitleRow}>
                    <Text style={styles.bookingName}>{item.fullName}</Text>
                    <Text style={styles.bookingCodeText}>
                      {item.bookingCode}
                    </Text>
                  </View>
                  <Text style={styles.bookingMeta}>
                    {item.company} · Host: {item.hostName}
                  </Text>
                  <Text style={styles.bookingSub}>
                    {item.scheduledTime} · {item.purpose} ·{' '}
                    {formatVisitType(item)}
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
        label="Find Booking"
        icon="search"
        variant="glass"
        onPress={onSubmitLookup}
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
      title="Scan your QR or look up booking"
      description="Scan your host invitation QR code, or search manually by booking code (BK-...), Pass ID, name, or phone."
      progress={progress}
      onBack={onBack}
      footer={isTablet ? undefined : phoneFooter}
    >
      {isTablet ? (
        <View style={styles.tabletSplit}>
          <View style={styles.tabletLeftColumn}>
            {scannerSection}
            {guideSection}
          </View>
          <View style={styles.tabletRightColumn}>{manualLookupSection}</View>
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
            manualLookupSection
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
  listSection: {
    gap: SPACING.sm + 2,
  },
  listHeading: {
    ...TYPOGRAPHY.overline,
    color: COLORS.textSecondary,
    paddingHorizontal: SPACING.xs,
  },
  bookingList: {
    gap: SPACING.sm + 2,
  },
  bookingRow: {
    minHeight: 74,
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
  bookingMain: {
    flex: 1,
    gap: 3,
  },
  bookingTitleRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  bookingName: {
    ...TYPOGRAPHY.heading,
    color: COLORS.brandNavy,
  },
  bookingCodeText: {
    ...TYPOGRAPHY.mono,
    color: COLORS.primary,
    letterSpacing: 0.4,
  },
  bookingMeta: {
    ...TYPOGRAPHY.label,
    color: COLORS.textSecondary,
  },
  bookingSub: {
    ...TYPOGRAPHY.caption,
  },
  emptyCard: {
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.xl,
  },
  emptyIconBox: {
    width: 44,
    height: 44,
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
    maxWidth: 340,
  },
  pressed: {
    opacity: 0.78,
    transform: [{ scale: 0.99 }],
  },
});
