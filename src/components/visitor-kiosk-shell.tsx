import React, { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  COLORS,
  FLOATING_SHADOW,
  RADIUS,
  SPACING,
  TYPOGRAPHY,
} from '../constants/theme';
import { VISITOR_CONFIG } from '../constants/visitor-config';
import { useHardwareBack } from '../hooks/use-hardware-back';
import { useKioskLayout } from '../hooks/use-kiosk-layout';
import { GatePassWordmark } from './gate-pass-logo';
import { Icon } from './icon';

export interface VisitorStepProgress {
  current: number;
  total: number;
  label?: string;
}

interface VisitorKioskShellProps {
  title?: string;
  eyebrow?: string;
  description?: string;
  /** Renders the Hub header (left icon-only Exit, centered brand, empty right spacer). */
  isHub?: boolean;
  progress?: VisitorStepProgress;
  onBack: () => void;
  /** Kept for caller compatibility; Cancel action is intentionally omitted from the header. */
  onCancel?: () => void;
  /** Hides Back once a flow is finished. Android back still works. */
  hideBack?: boolean;
  /** Main actions: below the content on tablets, a sticky bar on phones. */
  footer?: ReactNode;
  children: ReactNode;
}

/**
 * Shared frame for the visitor kiosk hub and every sub-flow.
 * Features a balanced 3-column navy header with an icon-only left action
 * (Exit on hub, Back on sub-flows), centered GatePass brand, and uncluttered right spacer.
 */
export function VisitorKioskShell({
  title,
  eyebrow,
  description,
  isHub = false,
  progress,
  onBack,
  hideBack = false,
  footer,
  children,
}: VisitorKioskShellProps) {
  const insets = useSafeAreaInsets();
  const { isTablet } = useKioskLayout();
  const bottomPadding = Math.max(insets.bottom, SPACING.lg);
  useHardwareBack(onBack);

  return (
    <View style={styles.root}>
      {/* Balanced 3-column Navy Brand Header */}
      <View style={styles.topBarWrapper} testID="kiosk-top-bar">
        <View style={[styles.topBar, isTablet && styles.topBarTablet]}>
          {/* Left slot: icon-only Exit on Hub, icon-only Back on sub-flows */}
          <View
            style={[
              styles.headerSideMobile,
              isTablet && styles.headerSideTablet,
            ]}
          >
            {isHub ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Exit Kiosk"
                accessibilityHint="Leaves Visitor Kiosk and returns to the welcome screen."
                onPress={onBack}
                hitSlop={8}
                style={({ pressed }) => [
                  styles.iconButton,
                  isTablet && styles.iconButtonTablet,
                  pressed && styles.pressed,
                ]}
              >
                <Icon
                  name="checkOut"
                  size={isTablet ? 20 : 19}
                  color={COLORS.textOnDark}
                  strokeWidth={2.2}
                />
              </Pressable>
            ) : !hideBack ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Back"
                onPress={onBack}
                hitSlop={8}
                style={({ pressed }) => [
                  styles.iconButton,
                  isTablet && styles.iconButtonTablet,
                  pressed && styles.pressed,
                ]}
              >
                <Icon
                  name="arrowLeft"
                  size={isTablet ? 20 : 19}
                  color={COLORS.textOnDark}
                  strokeWidth={2.2}
                />
              </Pressable>
            ) : null}
          </View>

          {/* Center slot: GatePassLogo + GatePassWordmark perfectly centered */}
          <View style={styles.headerCenter} testID="kiosk-header-brand">
            <GatePassWordmark size={isTablet ? 32 : 28} tone="light" />
          </View>

          {/* Right slot: symmetric empty spacer */}
          <View
            style={[
              styles.headerSideMobile,
              isTablet && styles.headerSideTablet,
              styles.headerRight,
            ]}
          />
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          isTablet && styles.contentTablet,
          {
            paddingBottom: isTablet
              ? Math.max(insets.bottom, SPACING.lg)
              : bottomPadding + SPACING.md,
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {progress ? <StepProgress {...progress} /> : null}

        {eyebrow || title || description ? (
          <View style={[styles.intro, isTablet && styles.introTablet]}>
            {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
            {title ? (
              <Text
                accessibilityRole="header"
                style={[styles.title, isTablet && styles.titleTablet]}
              >
                {title}
              </Text>
            ) : null}
            {description ? (
              <Text
                style={[
                  styles.description,
                  isTablet && styles.descriptionTablet,
                ]}
              >
                {description}
              </Text>
            ) : null}
          </View>
        ) : null}

        {children}

        {isTablet && footer ? (
          <View style={styles.footerTablet}>{footer}</View>
        ) : null}
      </ScrollView>

      {!isTablet && footer ? (
        <View
          style={[styles.footerPhone, { paddingBottom: bottomPadding }]}
          testID="kiosk-bottom-bar"
        >
          {footer}
        </View>
      ) : null}
    </View>
  );
}

function StepProgress({ current, total, label }: VisitorStepProgress) {
  const stepText = `Step ${current} of ${total}`;
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label ? `${stepText}: ${label}` : stepText}
      accessibilityValue={{ min: 1, max: total, now: current }}
      style={styles.progress}
    >
      <View style={styles.progressHeader}>
        <Text style={styles.progressStep}>{stepText}</Text>
        {label ? <Text style={styles.progressLabel}>{label}</Text> : null}
      </View>
      <View style={styles.progressTrack}>
        {Array.from({ length: total }, (_, index) => {
          const isCompleted = index < current - 1;
          const isCurrent = index === current - 1;
          return (
            <View
              key={index}
              style={[
                styles.progressSegment,
                isCompleted && styles.progressSegmentDone,
                isCurrent && styles.progressSegmentActive,
              ]}
            />
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  topBarWrapper: {
    backgroundColor: COLORS.brandNavy,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.brandNavySoft,
  },
  topBar: {
    width: '100%',
    maxWidth: VISITOR_CONFIG.KIOSK_MAX_WIDTH,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
  },
  topBarTablet: {
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.sm + 2,
  },
  headerSideMobile: {
    width: 48,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  headerSideTablet: {
    width: undefined,
    flex: 1,
    minHeight: 48,
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerRight: {
    alignItems: 'flex-end',
  },
  iconButton: {
    width: 42,
    height: 42,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.brandNavySoft,
    borderWidth: 1,
    borderColor: COLORS.hairlineOnDark,
  },
  iconButtonTablet: {
    width: 46,
    height: 46,
    borderRadius: RADIUS.md + 2,
  },
  pressed: {
    opacity: 0.72,
    transform: [{ scale: 0.96 }],
  },
  scroll: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    width: '100%',
    maxWidth: VISITOR_CONFIG.KIOSK_MAX_WIDTH,
    alignSelf: 'center',
    gap: SPACING.xl,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.xl,
  },
  contentTablet: {
    gap: SPACING.lg,
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.lg,
  },
  intro: {
    gap: SPACING.xs + 2,
  },
  introTablet: {
    gap: SPACING.xs,
  },
  eyebrow: {
    ...TYPOGRAPHY.overline,
    color: COLORS.primary,
    letterSpacing: 1.5,
  },
  title: {
    ...TYPOGRAPHY.display,
    color: COLORS.brandNavy,
    letterSpacing: -0.6,
  },
  titleTablet: {
    fontSize: 30,
    lineHeight: 36,
    letterSpacing: -0.7,
  },
  description: {
    ...TYPOGRAPHY.body,
    fontSize: 15,
    lineHeight: 22,
    marginTop: 2,
  },
  descriptionTablet: {
    fontSize: 15,
    lineHeight: 22,
  },
  progress: {
    gap: SPACING.sm,
  },
  progressHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  progressStep: {
    ...TYPOGRAPHY.overline,
    color: COLORS.primary,
    letterSpacing: 0.9,
  },
  progressLabel: {
    ...TYPOGRAPHY.label,
    color: COLORS.textSecondary,
  },
  progressTrack: {
    flexDirection: 'row',
    gap: SPACING.xs + 2,
  },
  progressSegment: {
    flex: 1,
    height: 4,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.border,
  },
  progressSegmentDone: {
    backgroundColor: COLORS.primary,
  },
  progressSegmentActive: {
    backgroundColor: COLORS.brandBlue,
  },
  footerTablet: {
    gap: SPACING.md,
    paddingTop: SPACING.xs,
    marginTop: 'auto',
  },
  footerPhone: {
    gap: SPACING.sm,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    ...FLOATING_SHADOW,
  },
});
