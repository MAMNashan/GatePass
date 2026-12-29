import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { useKioskLayout } from '../hooks/use-kiosk-layout';
import { PreRegisteredGroupMember, PreRegisteredVisit } from '../types/visitor';
import { AppButton } from './app-button';
import { AppTextInput } from './app-text-input';
import { CustomCard } from './custom-card';
import { Icon } from './icon';
import { VisitorInfoRows } from './visitor-info-rows';
import { VisitorKioskShell, VisitorStepProgress } from './visitor-kiosk-shell';

interface PreRegisteredGroupStepProps {
  progress: VisitorStepProgress;
  booking: PreRegisteredVisit;
  members: readonly PreRegisteredGroupMember[];
  groupNote: string;
  onToggleMember: (memberId: string) => void;
  onChangeGroupNote: (note: string) => void;
  onContinue: () => void;
  onBack: () => void;
}

/**
 * Conditional Group Details step shown only when a pre-registration is for a group.
 * Lists the lead visitor, total headcount, each member with attendance confirmation,
 * and an optional note/additional member field.
 */
export function PreRegisteredGroupStep({
  progress,
  booking,
  members,
  groupNote,
  onToggleMember,
  onChangeGroupNote,
  onContinue,
  onBack,
}: PreRegisteredGroupStepProps) {
  const { isTablet } = useKioskLayout();
  const confirmedMembers = members.filter(member => member.confirmed).length;
  const totalConfirmed = confirmedMembers + 1; // Includes lead visitor.

  return (
    <VisitorKioskShell
      title="Group details"
      description="Confirm the accompanying members arriving with your group before continuing to site safety terms."
      progress={progress}
      onBack={onBack}
      footer={
        <AppButton label="Continue" variant="glass" onPress={onContinue} />
      }
    >
      <View style={[styles.layout, isTablet && styles.layoutTablet]}>
        {/* Lead Visitor & Group Summary */}
        <CustomCard
          style={[
            styles.card,
            isTablet && styles.cardTablet,
            isTablet && styles.column,
          ]}
        >
          <Text style={styles.sectionEyebrow}>GROUP SUMMARY</Text>
          <VisitorInfoRows
            rows={[
              { label: 'Booking ID', value: booking.bookingCode },
              { label: 'Lead visitor', value: booking.fullName },
              { label: 'Company', value: booking.company },
              {
                label: 'Total headcount',
                value: `${booking.groupSize} visitors (${totalConfirmed} present)`,
              },
            ]}
          />
          <AppTextInput
            label="Additional member or group note (optional)"
            value={groupNote}
            onChangeText={onChangeGroupNote}
            placeholder="e.g. Late arrival or additional visitor name"
            maxLength={140}
          />
        </CustomCard>

        {/* Pre-Registered Group Members Checklist */}
        <CustomCard
          style={[
            styles.card,
            isTablet && styles.cardTablet,
            isTablet && styles.column,
          ]}
          testID="prereg-group-members-card"
        >
          <View style={styles.membersHeader}>
            <Text style={styles.sectionEyebrow}>GROUP MEMBERS</Text>
            <Text style={styles.membersCount}>
              {confirmedMembers} of {members.length} confirmed
            </Text>
          </View>

          <View style={styles.membersList}>
            {members.map(member => (
              <Pressable
                key={member.id}
                accessibilityRole="checkbox"
                accessibilityLabel={`${member.fullName}, ${member.role}`}
                accessibilityState={{ checked: member.confirmed }}
                onPress={() => onToggleMember(member.id)}
                style={({ pressed }) => [
                  styles.memberRow,
                  member.confirmed && styles.memberRowConfirmed,
                  pressed && styles.pressed,
                ]}
              >
                <View
                  style={[
                    styles.checkbox,
                    member.confirmed && styles.checkboxChecked,
                  ]}
                >
                  {member.confirmed ? (
                    <Icon
                      name="check"
                      size={15}
                      color={COLORS.white}
                      strokeWidth={3}
                    />
                  ) : null}
                </View>
                <View style={styles.flex}>
                  <Text style={styles.memberName}>{member.fullName}</Text>
                  <Text style={styles.memberRole}>{member.role}</Text>
                </View>
                <Text
                  style={[
                    styles.memberStatus,
                    member.confirmed && styles.memberStatusConfirmed,
                  ]}
                >
                  {member.confirmed ? 'Confirmed' : 'Pending'}
                </Text>
              </Pressable>
            ))}
          </View>
        </CustomCard>
      </View>
    </VisitorKioskShell>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  layout: {
    gap: SPACING.lg,
  },
  layoutTablet: {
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
  sectionEyebrow: {
    ...TYPOGRAPHY.overline,
    color: COLORS.primary,
    letterSpacing: 1.2,
  },
  membersHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  membersCount: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  membersList: {
    gap: SPACING.sm + 2,
  },
  memberRow: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingHorizontal: SPACING.md + 2,
    paddingVertical: SPACING.md,
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceAlt,
  },
  memberRowConfirmed: {
    borderColor: COLORS.primaryBorder,
    backgroundColor: COLORS.primaryLight,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: RADIUS.sm,
    borderWidth: 2,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primary,
  },
  memberName: {
    ...TYPOGRAPHY.subheading,
    color: COLORS.brandNavy,
  },
  memberRole: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
  memberStatus: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textMuted,
    fontWeight: '700',
  },
  memberStatusConfirmed: {
    color: COLORS.primaryPressed,
  },
  pressed: {
    opacity: 0.78,
  },
});
