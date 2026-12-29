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
import { findActiveVisit, signOutVisitor } from '../services/visitor-service';
import { useVisitorStore } from '../store/use-visitor-store';
import { VisitorVisit } from '../types/visitor';
import { formatDateTime } from '../utils/date-formatter';
import { formatVisitPurpose } from '../utils/visitor-validation';
import { AppButton } from './app-button';
import { AppTextInput } from './app-text-input';
import { CustomCard } from './custom-card';
import { Icon } from './icon';
import { formatVisitType, VisitorInfoRows } from './visitor-info-rows';
import { VisitorKioskShell } from './visitor-kiosk-shell';

type Step = 'find' | 'confirm' | 'done';

const TOTAL_STEPS = 3;

/** Searches active visitors by pass ID / phone or picks from active list to sign out. */
export function VisitorSignOutFlow({ onExit }: { onExit: () => void }) {
  const { isTablet } = useKioskLayout();
  const [step, setStep] = useState<Step>('find');
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [visit, setVisit] = useState<VisitorVisit | null>(null);

  const visits = useVisitorStore(state => state.visits);
  const searchActiveVisits = useVisitorStore(state => state.searchActiveVisits);

  const activeVisits = useMemo(
    () => searchActiveVisits(query),
    // Recompute whenever store visits change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [query, visits, searchActiveVisits],
  );

  const selectVisit = (candidate: VisitorVisit) => {
    setError(null);
    setVisit(candidate);
    setStep('confirm');
  };

  const submitQuery = () => {
    const result = findActiveVisit(query);
    if (result.status === 'found') {
      selectVisit(result.visit);
      return;
    }
    setError(
      result.status === 'already_signed_out'
        ? 'This visitor has already signed out.'
        : 'No active visit found. Check your pass ID or mobile number, or pick from the active list below.',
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
        onCancel={onExit}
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
            <Text style={styles.passCodeText}>{visit.passId}</Text>
          </View>
          <VisitorInfoRows
            rows={[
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

  return (
    <VisitorKioskShell
      key="find"
      title="Visitor sign out"
      description="Enter your Pass ID or mobile number, or select your active visit from the list below."
      progress={{ current: 1, total: TOTAL_STEPS, label: 'Find Active Visit' }}
      onBack={onExit}
      onCancel={onExit}
      footer={
        <AppButton
          label="Find My Visit"
          icon="search"
          variant="glass"
          onPress={submitQuery}
          disabled={!query.trim()}
        />
      }
    >
      <CustomCard style={isTablet && styles.cardTablet}>
        <AppTextInput
          label="Pass ID or mobile number"
          value={query}
          onChangeText={value => {
            setQuery(value);
            setError(null);
          }}
          error={error}
          placeholder="e.g. VIS-XXXXXX or 077 123 4567"
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect={false}
          maxLength={40}
          onSubmitEditing={submitQuery}
        />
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
                ? 'Check the Pass ID or mobile number and try again.'
                : 'Checked-in visitors will appear here when ready to sign out.'}
            </Text>
          </CustomCard>
        ) : (
          <View style={styles.activeList}>
            {activeVisits.map(item => (
              <Pressable
                key={item.passId}
                accessibilityRole="button"
                accessibilityLabel={`Sign out ${item.fullName}, pass ${item.passId}`}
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
                    <Text style={styles.passCodeText}>{item.passId}</Text>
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
    </VisitorKioskShell>
  );
}

const styles = StyleSheet.create({
  cardTablet: {
    padding: SPACING.xl,
    borderRadius: RADIUS.xl,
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
  passCodeText: {
    ...TYPOGRAPHY.mono,
    color: COLORS.successDark,
    letterSpacing: 0.4,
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
