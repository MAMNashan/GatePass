import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { Icon } from './icon';

/** Subtle informational note, announced to screen readers when it appears. */
export function VisitorNotice({ message }: { message: string }) {
  return (
    <View accessibilityLiveRegion="polite" style={styles.notice}>
      <Icon name="info" size={18} color={COLORS.primary} />
      <Text style={styles.text}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm + 2,
    padding: SPACING.md + 2,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
  },
  text: {
    ...TYPOGRAPHY.caption,
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textSecondary,
    flex: 1,
  },
});
