import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  CARD_SHADOW,
  COLORS,
  RADIUS,
  SPACING,
  SURFACES,
  TYPOGRAPHY,
} from '../constants/theme';
import { VISITOR_CONFIG } from '../constants/visitor-config';
import { useKioskLayout } from '../hooks/use-kiosk-layout';
import { VisitType } from '../types/visitor';
import { parseGroupSize } from '../utils/visitor-validation';
import { AppButton } from './app-button';
import { AppTextInput } from './app-text-input';
import { CustomCard } from './custom-card';
import { Icon, IconName } from './icon';
import { VisitorKioskShell, VisitorStepProgress } from './visitor-kiosk-shell';

const { MIN_GROUP_SIZE, MAX_GROUP_SIZE } = VISITOR_CONFIG;
const QUICK_GROUP_SIZES = [3, 5, 7] as const;

const CHECK_IN_GUIDE: readonly {
  icon: IconName;
  title: string;
  detail: string;
}[] = [
  {
    icon: 'phone',
    title: 'Quick mobile check',
    detail: 'Returning visitors skip straight to host selection.',
  },
  {
    icon: 'idCard',
    title: 'Simple visit details',
    detail: 'Confirm your name, company, host, and purpose.',
  },
  {
    icon: 'qr',
    title: 'Instant digital badge',
    detail: 'Receive your active QR visitor pass right away.',
  },
];

interface VisitorTypeStepProps {
  progress: VisitorStepProgress;
  visitType: VisitType | null;
  onSelectType: (visitType: VisitType) => void;
  groupSize: string;
  onChangeGroupSize: (value: string) => void;
  coVisitorNames: string;
  onChangeCoVisitorNames: (value: string) => void;
  onContinue: () => void;
  onBack: () => void;
  onCancel?: () => void;
}

export function VisitorTypeStep({
  progress,
  visitType,
  onSelectType,
  groupSize,
  onChangeGroupSize,
  coVisitorNames,
  onChangeCoVisitorNames,
  onContinue,
  onBack,
}: VisitorTypeStepProps) {
  const { isTablet } = useKioskLayout();
  const parsedSize = parseGroupSize(groupSize);
  const isGroup = visitType === 'group';
  const canContinue = visitType !== null && (!isGroup || parsedSize !== null);

  const changeSizeBy = (amount: number) => {
    const next = (Number(groupSize) || MIN_GROUP_SIZE) + amount;
    onChangeGroupSize(
      String(Math.min(MAX_GROUP_SIZE, Math.max(MIN_GROUP_SIZE, next))),
    );
  };

  return (
    <VisitorKioskShell
      title="How are you visiting?"
      description="Check in on your own, or register a group under one lead visitor."
      progress={progress}
      onBack={onBack}
      footer={
        <AppButton
          label="Continue"
          variant="glass"
          onPress={onContinue}
          disabled={!canContinue}
        />
      }
    >
      <View
        accessibilityRole="radiogroup"
        style={[styles.options, isTablet && styles.optionsTablet]}
      >
        <VisitTypeCard
          label="Visit as Individual"
          description="Just me (1 visitor)"
          caption="Single pass · fastest check-in"
          icon="user"
          isSelected={visitType === 'individual'}
          isTablet={isTablet}
          onPress={() => onSelectType('individual')}
        />
        <VisitTypeCard
          label="Visit as Group"
          description="2 or more visitors with one lead contact"
          caption="One lead visitor · group QR pass"
          icon="usersRound"
          isSelected={isGroup}
          isTablet={isTablet}
          onPress={() => onSelectType('group')}
        />
      </View>

      {isGroup ? (
        <CustomCard style={[styles.groupCard, isTablet && styles.groupTablet]}>
          <View
            style={[styles.groupTopBar, isTablet && styles.groupTopBarTablet]}
          >
            <View style={isTablet && styles.groupHeaderTablet}>
              <Text style={styles.groupTitle}>Group details</Text>
              <Text style={styles.groupSubtitle}>
                Pick a quick size or enter the exact number of visitors.
              </Text>
            </View>

            <View
              style={[
                styles.quickSelectSection,
                isTablet && styles.quickSelectSectionTablet,
              ]}
            >
              {!isTablet ? (
                <Text style={styles.quickSelectLabel}>Quick select</Text>
              ) : null}
              <View style={styles.quickSelectRow}>
                {QUICK_GROUP_SIZES.map(size => {
                  const isSelected = parsedSize === size;
                  return (
                    <Pressable
                      key={size}
                      accessibilityRole="button"
                      accessibilityLabel={`Select group of ${size}`}
                      accessibilityState={{ selected: isSelected }}
                      onPress={() => onChangeGroupSize(String(size))}
                      style={({ pressed }) => [
                        styles.quickChip,
                        isTablet && styles.quickChipTablet,
                        isSelected && styles.quickChipSelected,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text
                        style={[
                          styles.quickChipValue,
                          isSelected && styles.quickChipValueSelected,
                        ]}
                      >
                        {size}
                      </Text>
                      <Text
                        style={[
                          styles.quickChipUnit,
                          isSelected && styles.quickChipUnitSelected,
                        ]}
                      >
                        visitors
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>

          <View style={[styles.groupFields, isTablet && styles.row]}>
            <View style={[styles.sizeRow, isTablet && styles.column]}>
              <StepperButton
                icon="minus"
                label="Decrease group size"
                disabled={parsedSize === MIN_GROUP_SIZE}
                onPress={() => changeSizeBy(-1)}
              />
              <View style={styles.column}>
                <AppTextInput
                  label="Group size"
                  value={groupSize}
                  onChangeText={value =>
                    onChangeGroupSize(value.replace(/\D/gu, ''))
                  }
                  keyboardType="number-pad"
                  maxLength={2}
                  error={
                    parsedSize === null
                      ? `Group visits require at least ${MIN_GROUP_SIZE} visitors (max ${MAX_GROUP_SIZE}).`
                      : null
                  }
                  helperText="Total people including lead visitor"
                  style={styles.sizeInput}
                />
              </View>
              <StepperButton
                icon="plus"
                label="Increase group size"
                disabled={parsedSize === MAX_GROUP_SIZE}
                onPress={() => changeSizeBy(1)}
              />
            </View>
            <View style={isTablet && styles.column}>
              <AppTextInput
                label="Co-visitor names (optional)"
                value={coVisitorNames}
                onChangeText={onChangeCoVisitorNames}
                placeholder="e.g. Rohan Dias, Elena Cruz"
                helperText="Separate multiple names with commas."
                maxLength={160}
              />
            </View>
          </View>
        </CustomCard>
      ) : (
        <View style={[styles.guideCard, isTablet && styles.guideCardTablet]}>
          <Text style={styles.guideEyebrow}>WHAT TO EXPECT</Text>
          <View style={[styles.guideList, isTablet && styles.guideListTablet]}>
            {CHECK_IN_GUIDE.map(({ icon, title, detail }) => (
              <View
                key={title}
                style={[styles.guideItem, isTablet && styles.guideItemTablet]}
              >
                <View style={styles.guideIcon}>
                  <Icon name={icon} size={18} color={COLORS.primary} />
                </View>
                <View style={styles.guideText}>
                  <Text style={styles.guideTitle}>{title}</Text>
                  <Text style={styles.guideDetail}>{detail}</Text>
                </View>
              </View>
            ))}
          </View>
        </View>
      )}
    </VisitorKioskShell>
  );
}

interface VisitTypeCardProps {
  label: string;
  description: string;
  caption: string;
  icon: IconName;
  isSelected: boolean;
  isTablet: boolean;
  onPress: () => void;
}

function VisitTypeCard({
  label,
  description,
  caption,
  icon,
  isSelected,
  isTablet,
  onPress,
}: VisitTypeCardProps) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={`${label}, ${description}`}
      accessibilityState={{ checked: isSelected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.typeCard,
        isTablet && styles.typeCardFlex,
        isTablet && styles.typeCardTablet,
        isSelected && styles.typeCardSelected,
        pressed && styles.pressed,
      ]}
    >
      {isTablet ? (
        <>
          <View style={styles.typeCardTopRow}>
            <View
              style={[
                styles.typeIcon,
                styles.typeIconTablet,
                isSelected && styles.typeIconSelected,
              ]}
            >
              <Icon
                name={icon}
                size={26}
                color={isSelected ? COLORS.white : COLORS.primary}
              />
            </View>
            <RadioIndicator isSelected={isSelected} />
          </View>
          <View style={styles.typeCopy}>
            <Text
              style={[
                styles.typeLabel,
                styles.typeLabelTablet,
                isSelected && styles.typeLabelSelected,
              ]}
            >
              {label}
            </Text>
            <Text style={styles.typeDescription}>{description}</Text>
            <Text style={styles.typeCaption}>{caption}</Text>
          </View>
        </>
      ) : (
        <>
          <View
            style={[styles.typeIcon, isSelected && styles.typeIconSelected]}
          >
            <Icon
              name={icon}
              size={24}
              color={isSelected ? COLORS.white : COLORS.primary}
            />
          </View>
          <View style={[styles.typeCopy, styles.column]}>
            <Text
              style={[styles.typeLabel, isSelected && styles.typeLabelSelected]}
            >
              {label}
            </Text>
            <Text style={styles.typeDescription}>{description}</Text>
            <Text style={styles.typeCaption}>{caption}</Text>
          </View>
          <RadioIndicator isSelected={isSelected} />
        </>
      )}
    </Pressable>
  );
}

function RadioIndicator({ isSelected }: { isSelected: boolean }) {
  return (
    <View style={[styles.radio, isSelected && styles.radioSelected]}>
      {isSelected ? (
        <Icon name="check" size={14} color={COLORS.white} strokeWidth={3} />
      ) : null}
    </View>
  );
}

interface StepperButtonProps {
  icon: IconName;
  label: string;
  disabled: boolean;
  onPress: () => void;
}

function StepperButton({ icon, label, disabled, onPress }: StepperButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.stepper,
        (disabled || pressed) && styles.dimmed,
      ]}
    >
      <Icon name={icon} size={22} color={COLORS.primary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  options: {
    gap: SPACING.md,
  },
  optionsTablet: {
    flexDirection: 'row',
    gap: SPACING.lg,
  },
  typeCard: {
    ...SURFACES.card,
    minHeight: 104,
    paddingHorizontal: SPACING.lg + 2,
    paddingVertical: SPACING.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.lg,
    borderRadius: RADIUS.lg + 2,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    ...CARD_SHADOW,
  },
  typeCardFlex: {
    flex: 1,
  },
  typeCardTablet: {
    minHeight: 168,
    padding: SPACING.xl,
    borderRadius: RADIUS.xl,
    flexDirection: 'column',
    alignItems: 'stretch',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  typeCardSelected: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primaryLight,
  },
  typeCardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  typeIcon: {
    width: 52,
    height: 52,
    borderRadius: RADIUS.lg,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
  },
  typeIconTablet: {
    width: 56,
    height: 56,
  },
  typeIconSelected: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  typeCopy: {
    gap: 2,
  },
  typeLabel: {
    ...TYPOGRAPHY.heading,
    color: COLORS.brandNavy,
  },
  typeLabelTablet: {
    ...TYPOGRAPHY.title,
    color: COLORS.brandNavy,
  },
  typeLabelSelected: {
    color: COLORS.primaryPressed,
  },
  typeDescription: {
    ...TYPOGRAPHY.body,
    fontSize: 14,
    lineHeight: 20,
  },
  typeCaption: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  radio: {
    width: 24,
    height: 24,
    borderRadius: RADIUS.full,
    borderWidth: 2,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surface,
  },
  radioSelected: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primary,
  },
  groupCard: {
    gap: SPACING.md + 2,
  },
  groupTablet: {
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.lg + 2,
    borderRadius: RADIUS.xl,
    gap: SPACING.lg,
  },
  groupTopBar: {
    gap: SPACING.md,
  },
  groupTopBarTablet: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xl,
  },
  groupHeaderTablet: {
    flexShrink: 1,
    gap: 2,
  },
  groupTitle: {
    ...TYPOGRAPHY.heading,
    color: COLORS.brandNavy,
  },
  groupSubtitle: {
    ...TYPOGRAPHY.caption,
    fontSize: 13,
    lineHeight: 18,
  },
  quickSelectSection: {
    gap: SPACING.xs + 2,
  },
  quickSelectSectionTablet: {
    flexShrink: 0,
  },
  quickSelectLabel: {
    ...TYPOGRAPHY.label,
    color: COLORS.textSecondary,
  },
  quickSelectRow: {
    flexDirection: 'row',
    gap: SPACING.sm + 2,
  },
  quickChip: {
    flex: 1,
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
    gap: SPACING.xs + 1,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 2,
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
  },
  quickChipTablet: {
    flex: undefined,
    minWidth: 112,
  },
  quickChipSelected: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primary,
  },
  quickChipValue: {
    ...TYPOGRAPHY.heading,
    fontSize: 17,
    color: COLORS.brandNavy,
    fontVariant: ['tabular-nums'],
  },
  quickChipValueSelected: {
    color: COLORS.white,
  },
  quickChipUnit: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textMuted,
  },
  quickChipUnitSelected: {
    color: 'rgba(255, 255, 255, 0.88)',
  },
  groupFields: {
    gap: SPACING.md,
  },
  row: {
    flexDirection: 'row',
    gap: SPACING.xl,
  },
  column: {
    flex: 1,
  },
  sizeRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
  },
  sizeInput: {
    textAlign: 'center',
    fontSize: 20,
    fontWeight: '700',
  },
  stepper: {
    width: 54,
    height: 54,
    marginTop: SPACING.xl,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
  },
  guideCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg + 2,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg + 2,
    gap: SPACING.md,
    ...CARD_SHADOW,
  },
  guideCardTablet: {
    padding: SPACING.xl,
    borderRadius: RADIUS.xl,
    gap: SPACING.lg,
  },
  guideEyebrow: {
    ...TYPOGRAPHY.overline,
    color: COLORS.textMuted,
    letterSpacing: 1.2,
  },
  guideList: {
    gap: SPACING.md,
  },
  guideListTablet: {
    flexDirection: 'row',
    gap: SPACING.xl,
  },
  guideItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
  },
  guideItemTablet: {
    flex: 1,
  },
  guideIcon: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guideText: {
    flex: 1,
    gap: 2,
  },
  guideTitle: {
    ...TYPOGRAPHY.subheading,
    fontSize: 14,
    color: COLORS.brandNavy,
  },
  guideDetail: {
    ...TYPOGRAPHY.caption,
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.textSecondary,
  },
  pressed: {
    opacity: 0.8,
    transform: [{ scale: 0.985 }],
  },
  dimmed: {
    opacity: 0.5,
  },
});
