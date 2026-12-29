import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  COLORS,
  RADIUS,
  SPACING,
  SURFACES,
  TYPOGRAPHY,
} from '../constants/theme';
import { VISITOR_TERMS } from '../constants/visitor-config';
import { useKioskLayout } from '../hooks/use-kiosk-layout';
import { AppButton } from './app-button';
import { Icon, IconName } from './icon';
import { VisitorKioskShell, VisitorStepProgress } from './visitor-kiosk-shell';

interface VisitorTermsStepProps {
  progress: VisitorStepProgress;
  hasAccepted: boolean;
  onChangeAccepted: (hasAccepted: boolean) => void;
  onComplete: () => void;
  onBack: () => void;
  onCancel?: () => void;
  confirmLabel?: string;
  confirmIcon?: IconName;
}

export function VisitorTermsStep({
  progress,
  hasAccepted,
  onChangeAccepted,
  onComplete,
  onBack,
  confirmLabel = 'Generate Pass',
  confirmIcon = 'qr',
}: VisitorTermsStepProps) {
  const { isTablet } = useKioskLayout();

  return (
    <VisitorKioskShell
      title="Site safety & visitor terms"
      description="Review the site safety rules below and confirm your acceptance before continuing."
      progress={progress}
      onBack={onBack}
      footer={
        <AppButton
          label={confirmLabel}
          icon={confirmIcon}
          variant="glass"
          onPress={onComplete}
          disabled={!hasAccepted}
        />
      }
    >
      <View style={[styles.card, isTablet && styles.cardTablet]}>
        <View style={styles.cardHeader}>
          <Icon name="shield" size={18} color={COLORS.primary} />
          <Text style={styles.cardHeaderText}>
            Site Safety Rules & Visitor Conditions
          </Text>
        </View>
        <ScrollView
          nestedScrollEnabled
          persistentScrollbar
          contentContainerStyle={styles.terms}
        >
          {VISITOR_TERMS.map(({ title, body }, index) => (
            <View key={title} style={styles.term}>
              <Text style={styles.termTitle}>
                {index + 1}. {title}
              </Text>
              <Text style={styles.termBody}>{body}</Text>
            </View>
          ))}
        </ScrollView>
      </View>

      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel="I have read and accept the site safety rules and visitor terms"
        accessibilityState={{ checked: hasAccepted }}
        onPress={() => onChangeAccepted(!hasAccepted)}
        style={({ pressed }) => [
          styles.accept,
          hasAccepted && styles.acceptChecked,
          pressed && styles.pressed,
        ]}
      >
        <View style={[styles.box, hasAccepted && styles.boxChecked]}>
          {hasAccepted ? (
            <Icon name="check" size={18} color={COLORS.white} strokeWidth={3} />
          ) : null}
        </View>
        <Text style={styles.acceptText}>
          I have read and accept the site safety rules and visitor terms
        </Text>
      </Pressable>
    </VisitorKioskShell>
  );
}

const styles = StyleSheet.create({
  card: {
    ...SURFACES.card,
    padding: 0,
    height: 320,
    overflow: 'hidden',
  },
  cardTablet: {
    height: 440,
    borderRadius: RADIUS.xl,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.md + 2,
    backgroundColor: COLORS.surfaceAlt,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  cardHeaderText: {
    ...TYPOGRAPHY.subheading,
    color: COLORS.brandNavy,
  },
  terms: {
    gap: SPACING.lg,
    padding: SPACING.xl,
  },
  term: {
    gap: SPACING.xs,
  },
  termTitle: {
    ...TYPOGRAPHY.subheading,
  },
  termBody: {
    ...TYPOGRAPHY.body,
    fontSize: 14,
    lineHeight: 20,
  },
  accept: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    padding: SPACING.lg,
    borderRadius: RADIUS.lg,
    borderWidth: 1.5,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
  },
  acceptChecked: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primaryLight,
  },
  pressed: {
    opacity: 0.78,
  },
  box: {
    width: 28,
    height: 28,
    borderRadius: RADIUS.sm,
    borderWidth: 2,
    borderColor: COLORS.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surface,
  },
  boxChecked: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primary,
  },
  acceptText: {
    ...TYPOGRAPHY.subheading,
    flex: 1,
  },
});
