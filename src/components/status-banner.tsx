import React from 'react';
import { Pressable, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';

export type StatusBannerVariant = 'offline' | 'slow-network' | 'error' | 'info';

interface StatusBannerProps {
  variant: StatusBannerVariant;
  message: string;
  onRetry?: () => void;
}

const variantStyles: Record<StatusBannerVariant, ViewStyle> = {
  offline: {
    backgroundColor: COLORS.dangerLight,
    borderColor: COLORS.dangerBorder,
  },
  'slow-network': {
    backgroundColor: COLORS.warningLight,
    borderColor: COLORS.warningBorder,
  },
  error: {
    backgroundColor: COLORS.dangerLight,
    borderColor: COLORS.dangerBorder,
  },
  info: {
    backgroundColor: COLORS.primaryLight,
    borderColor: COLORS.borderStrong,
  },
};

const variantTextColors: Record<StatusBannerVariant, string> = {
  offline: COLORS.dangerDark,
  'slow-network': COLORS.warning,
  error: COLORS.dangerDark,
  info: COLORS.primary,
};

export function StatusBanner({ variant, message, onRetry }: StatusBannerProps) {
  const tint = variantTextColors[variant];

  return (
    <View
      accessibilityRole="alert"
      style={[styles.container, variantStyles[variant]]}
    >
      <Text style={[styles.message, { color: tint }]}>{message}</Text>
      {onRetry ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Retry"
          hitSlop={8}
          onPress={onRetry}
          style={({ pressed }) => [
            styles.retryButton,
            pressed && styles.retryPressed,
          ]}
        >
          <Text style={[styles.retryText, { color: tint }]}>Retry</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
  message: {
    ...TYPOGRAPHY.body,
    flex: 1,
  },
  retryButton: {
    paddingVertical: SPACING.xs,
    paddingHorizontal: SPACING.sm,
  },
  retryPressed: {
    opacity: 0.6,
  },
  retryText: {
    ...TYPOGRAPHY.caption,
    fontWeight: '700',
  },
});
