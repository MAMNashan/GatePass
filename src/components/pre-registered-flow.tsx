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
  checkInVisitor,
  findBooking,
  isVisitorOnSite,
} from '../services/visitor-service';
import { useVisitorStore } from '../store/use-visitor-store';
import { PreRegisteredVisit, VisitorVisit } from '../types/visitor';
import { AppButton } from './app-button';
import { AppTextInput } from './app-text-input';
import { CustomCard } from './custom-card';
import { Icon } from './icon';
import { VisitorBadgeStep } from './visitor-badge-step';
import { formatVisitType, VisitorInfoRows } from './visitor-info-rows';
import { VisitorKioskShell } from './visitor-kiosk-shell';
import { VisitorTermsStep } from './visitor-terms-step';

type Step = 'find' | 'confirm' | 'terms';

const TOTAL_STEPS = 4;

/** Booking lookup (code, phone, email, or name), preview, terms, and QR badge. */
export function PreRegisteredFlow({ onExit }: { onExit: () => void }) {
  const { isTablet } = useKioskLayout();
  const [step, setStep] = useState<Step>('find');
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [booking, setBooking] = useState<PreRegisteredVisit | null>(null);
  const [hasAcceptedTerms, setHasAcceptedTerms] = useState(false);
  const [visit, setVisit] = useState<VisitorVisit | null>(null);

  const bookings = useVisitorStore(state => state.bookings);
  const visits = useVisitorStore(state => state.visits);
  const searchBookings = useVisitorStore(state => state.searchBookings);

  const matchingBookings = useMemo(
    () => searchBookings(query),
    // Re-filter whenever bookings or check-in visits change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [query, bookings, visits, searchBookings],
  );

  const selectBooking = (candidate: PreRegisteredVisit) => {
    if (isVisitorOnSite(candidate.phone)) {
      setError(
        `${candidate.fullName} is already checked in on site. Sign out first or ask reception for help.`,
      );
      return;
    }
    setError(null);
    setBooking(candidate);
    setHasAcceptedTerms(false);
    setStep('confirm');
  };

  const submitQuery = () => {
    const result = findBooking(query);
    if (result.status === 'already_used') {
      setError('This pre-registered booking has already been checked in.');
      return;
    }
    if (result.status === 'not_found') {
      setError(
        'No matching booking found. Check your booking code, phone, email, or name.',
      );
      return;
    }
    selectBooking(result.booking);
  };

  if (visit) {
    return (
      <VisitorBadgeStep
        visit={visit}
        progress={{
          current: 4,
          total: TOTAL_STEPS,
          label: 'Digital QR Badge',
        }}
        onDone={onExit}
      />
    );
  }

  if (step === 'terms' && booking) {
    return (
      <VisitorTermsStep
        progress={{
          current: 3,
          total: TOTAL_STEPS,
          label: 'Terms & Conditions',
        }}
        hasAccepted={hasAcceptedTerms}
        onChangeAccepted={setHasAcceptedTerms}
        onComplete={() => setVisit(checkInVisitor(booking))}
        onBack={() => setStep('confirm')}
        onCancel={onExit}
      />
    );
  }

  if (step === 'confirm' && booking) {
    return (
      <VisitorKioskShell
        key="confirm"
        title="Confirm your booking"
        description="Verify your pre-registered details below before reviewing site safety rules."
        progress={{
          current: 2,
          total: TOTAL_STEPS,
          label: 'Booking Preview',
        }}
        onBack={() => setStep('find')}
        onCancel={onExit}
        footer={
          <AppButton
            label="Confirm & Continue"
            variant="glass"
            onPress={() => setStep('terms')}
          />
        }
      >
        <View style={[styles.split, isTablet && styles.splitTablet]}>
          <CustomCard
            style={[
              styles.card,
              isTablet && styles.cardTablet,
              isTablet && styles.column,
            ]}
          >
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Visitor Profile</Text>
              <Text style={styles.bookingCodeText}>{booking.bookingCode}</Text>
            </View>
            <VisitorInfoRows
              rows={[
                { label: 'Name', value: booking.fullName },
                { label: 'Company', value: booking.company },
                { label: 'Mobile', value: booking.phone },
                { label: 'Email', value: booking.email ?? 'Not provided' },
              ]}
            />
          </CustomCard>

          <CustomCard
            style={[
              styles.card,
              isTablet && styles.cardTablet,
              isTablet && styles.column,
            ]}
          >
            <Text style={styles.sectionTitle}>Visit Details</Text>
            <VisitorInfoRows
              rows={[
                { label: 'Scheduled', value: booking.scheduledTime },
                { label: 'Host', value: booking.hostName },
                { label: 'Purpose', value: booking.purpose },
                { label: 'Visit type', value: formatVisitType(booking) },
                ...(booking.coVisitorNames.length > 0
                  ? [
                      {
                        label: 'Co-visitors',
                        value: booking.coVisitorNames.join(', '),
                      },
                    ]
                  : []),
              ]}
            />
          </CustomCard>
        </View>
      </VisitorKioskShell>
    );
  }

  return (
    <VisitorKioskShell
      key="find"
      title="Pre-registered check-in"
      description="Search by booking code, mobile number, email, or name — or tap your scheduled visit below."
      progress={{ current: 1, total: TOTAL_STEPS, label: 'Find Booking' }}
      onBack={onExit}
      onCancel={onExit}
      footer={
        <AppButton
          label="Find Booking"
          icon="search"
          variant="glass"
          onPress={submitQuery}
          disabled={!query.trim()}
        />
      }
    >
      <CustomCard style={[styles.card, isTablet && styles.cardTablet]}>
        <AppTextInput
          label="Booking code, phone, email, or name"
          value={query}
          onChangeText={value => {
            setQuery(value);
            setError(null);
          }}
          error={error}
          helperText="Sample bookings: BK-1001, BK-1002, BK-1003."
          placeholder="e.g. BK-1001, Priya Raman, or 070 111 2233"
          autoCapitalize="none"
          autoComplete="off"
          autoCorrect={false}
          maxLength={80}
          onSubmitEditing={submitQuery}
        />
      </CustomCard>

      <View style={styles.listSection}>
        <Text style={styles.listHeading}>
          {query.trim()
            ? `Matching bookings (${matchingBookings.length})`
            : `Expected today (${matchingBookings.length})`}
        </Text>
        {matchingBookings.length === 0 ? (
          <CustomCard style={[styles.emptyCard, isTablet && styles.cardTablet]}>
            <View style={styles.emptyIconBox}>
              <Icon name="calendarCheck" size={24} color={COLORS.textMuted} />
            </View>
            <Text style={styles.emptyTitle}>
              {query.trim()
                ? 'No matching bookings'
                : 'All bookings checked in'}
            </Text>
            <Text style={styles.emptyText}>
              {query.trim()
                ? 'Try a different booking code, mobile number, email, or visitor name.'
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
                onPress={() => selectBooking(item)}
                style={({ pressed }) => [
                  styles.bookingRow,
                  isTablet && styles.bookingRowTablet,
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
    </VisitorKioskShell>
  );
}

const styles = StyleSheet.create({
  split: {
    gap: SPACING.lg,
  },
  splitTablet: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.xl,
  },
  column: {
    flex: 1,
  },
  card: {
    gap: SPACING.md,
  },
  cardTablet: {
    padding: SPACING.xl,
    borderRadius: RADIUS.xl,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  sectionTitle: {
    ...TYPOGRAPHY.heading,
    color: COLORS.brandNavy,
  },
  bookingCodeText: {
    ...TYPOGRAPHY.mono,
    color: COLORS.primary,
    letterSpacing: 0.4,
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
  bookingRowTablet: {
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.lg + 2,
    borderRadius: RADIUS.xl,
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
