import React, { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
} from 'react-native';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { Icon } from './icon';

interface AppTextInputProps
  extends Omit<TextInputProps, 'value' | 'onChangeText'> {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  error?: string | null;
  helperText?: string;
  /** When set, renders a compact circular `X` clear button inside the input while non-empty. */
  onClear?: () => void;
  clearAccessibilityLabel?: string;
}

export function AppTextInput({
  label,
  value,
  onChangeText,
  error,
  helperText,
  onClear,
  clearAccessibilityLabel,
  onFocus,
  onBlur,
  style,
  ...inputProps
}: AppTextInputProps) {
  const [isFocused, setIsFocused] = useState(false);
  const showClear = Boolean(onClear && value.length > 0);

  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>
      <View
        style={[
          styles.inputWrap,
          isFocused && !error ? styles.inputFocused : null,
          error ? styles.inputError : null,
        ]}
      >
        <TextInput
          {...inputProps}
          accessibilityLabel={inputProps.accessibilityLabel ?? label}
          accessibilityHint={
            inputProps.accessibilityHint ?? helperText ?? undefined
          }
          value={value}
          onChangeText={onChangeText}
          onFocus={event => {
            setIsFocused(true);
            onFocus?.(event);
          }}
          onBlur={event => {
            setIsFocused(false);
            onBlur?.(event);
          }}
          style={[styles.input, showClear && styles.inputWithClear, style]}
          placeholderTextColor={COLORS.textMuted}
        />
        {showClear && onClear ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={clearAccessibilityLabel ?? `Clear ${label}`}
            hitSlop={8}
            onPress={onClear}
            style={({ pressed }) => [
              styles.clearButton,
              pressed && styles.clearButtonPressed,
            ]}
          >
            <Icon name="x" size={14} color={COLORS.textSecondary} />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : helperText ? (
        <Text style={styles.helper}>{helperText}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: SPACING.xs,
  },
  label: {
    ...TYPOGRAPHY.subheading,
  },
  inputWrap: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
  },
  input: {
    flex: 1,
    minHeight: 52,
    paddingHorizontal: SPACING.lg,
    color: COLORS.textPrimary,
    fontSize: 16,
  },
  inputWithClear: {
    paddingRight: SPACING.xs,
  },
  clearButton: {
    width: 28,
    height: 28,
    borderRadius: 14,
    marginRight: SPACING.sm + 2,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearButtonPressed: {
    opacity: 0.72,
  },
  inputError: {
    borderColor: COLORS.danger,
    borderWidth: 1.5,
  },
  inputFocused: {
    borderColor: COLORS.primary,
    borderWidth: 1.5,
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.16,
    shadowRadius: 5,
    elevation: 2,
  },
  error: {
    ...TYPOGRAPHY.caption,
    color: COLORS.dangerDark,
  },
  helper: {
    ...TYPOGRAPHY.caption,
  },
});
