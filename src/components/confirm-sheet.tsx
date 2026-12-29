import React, { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { BottomSheet } from './bottom-sheet';
import { AppButton } from './app-button';
import { Icon, IconName } from './icon';

interface ConfirmSheetProps {
  visible: boolean;
  icon: IconName;
  title: string;
  message: string;
  confirmLabel: string;
  /** Accessibility label for the confirm button, when it must differ. */
  confirmAccessibilityLabel?: string;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  testID?: string;
  /** Extra details between the message and the buttons. */
  children?: ReactNode;
}

/** Glass confirmation pop-up for destructive actions. */
export function ConfirmSheet({
  visible,
  icon,
  title,
  message,
  confirmLabel,
  confirmAccessibilityLabel,
  loading = false,
  onConfirm,
  onCancel,
  testID,
  children,
}: ConfirmSheetProps) {
  return (
    <BottomSheet
      visible={visible}
      onClose={loading ? () => undefined : onCancel}
      testID={testID}
    >
      <View style={styles.header}>
        <View style={styles.icon}>
          <Icon name={icon} size={22} color={COLORS.danger} />
        </View>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        <Text style={styles.message}>{message}</Text>
      </View>
      {children}
      <View style={styles.actions}>
        <AppButton
          label={confirmLabel}
          variant="danger"
          size="md"
          loading={loading}
          disabled={loading}
          onPress={onConfirm}
          accessibilityLabel={confirmAccessibilityLabel}
        />
        <AppButton
          label="Cancel"
          variant="outline"
          size="md"
          disabled={loading}
          onPress={onCancel}
        />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  header: {
    alignItems: 'center',
    gap: SPACING.sm,
  },
  icon: {
    width: 56,
    height: 56,
    borderRadius: RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.dangerLight,
    borderWidth: 1,
    borderColor: COLORS.dangerBorder,
    marginBottom: SPACING.xs,
  },
  title: {
    ...TYPOGRAPHY.heading,
    textAlign: 'center',
  },
  message: {
    ...TYPOGRAPHY.body,
    textAlign: 'center',
  },
  actions: {
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
});
