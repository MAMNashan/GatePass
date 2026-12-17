import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { AppButton } from './app-button';
import { BottomSheet } from './bottom-sheet';
import { Icon } from './icon';

interface ErrorSheetProps {
  visible: boolean;
  title: string;
  message: string;
  actionLabel: string;
  onClose: () => void;
  testID?: string;
}

/** Bottom-sheet error pop-up with an icon, title, message and one action. */
export function ErrorSheet({
  visible,
  title,
  message,
  actionLabel,
  onClose,
  testID,
}: ErrorSheetProps) {
  return (
    <BottomSheet visible={visible} onClose={onClose} testID={testID}>
      <View style={styles.header}>
        <View style={styles.iconHalo}>
          <View style={styles.icon}>
            <Icon name="x" size={20} color={COLORS.white} strokeWidth={2.8} />
          </View>
        </View>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        <Text style={styles.message}>{message}</Text>
      </View>
      <AppButton label={actionLabel} onPress={onClose} />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  header: {
    alignItems: 'center',
    gap: SPACING.sm,
  },
  iconHalo: {
    width: 64,
    height: 64,
    borderRadius: RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.dangerLight,
    borderWidth: 1,
    borderColor: COLORS.dangerBorder,
    marginBottom: SPACING.xs,
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.danger,
  },
  title: {
    ...TYPOGRAPHY.heading,
    textAlign: 'center',
  },
  message: {
    ...TYPOGRAPHY.body,
    textAlign: 'center',
    marginBottom: SPACING.sm,
  },
});
