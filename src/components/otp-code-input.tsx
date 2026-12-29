import React from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';

interface OtpCodeInputProps {
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
  accessibilityLabel?: string;
  accessibilityHint?: string;
}

export function OtpCodeInput({
  value,
  onChange,
  error,
  accessibilityLabel = '6-digit email verification code',
  accessibilityHint = 'Enter the six-digit code sent to your email',
}: OtpCodeInputProps) {
  const digits = Array.from({ length: 6 }, (_, index) => value[index] ?? '');

  return (
    <View style={styles.container}>
      <Text style={styles.label}>6-digit code</Text>
      <View style={styles.boxes}>
        {digits.map((digit, index) => (
          <View
            key={index}
            style={[
              styles.box,
              digit ? styles.boxFilled : null,
              !error && index === value.length ? styles.boxActive : null,
              error ? styles.boxError : null,
            ]}
            accessible={false}
          >
            <Text style={styles.digit}>{digit}</Text>
          </View>
        ))}
      </View>
      <TextInput
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
        autoComplete="one-time-code"
        keyboardType="number-pad"
        maxLength={6}
        onChangeText={text => onChange(text.replace(/\D/gu, '').slice(0, 6))}
        returnKeyType="done"
        textContentType="oneTimeCode"
        value={value}
        style={styles.input}
        caretHidden
      />
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: SPACING.sm,
  },
  label: {
    ...TYPOGRAPHY.subheading,
  },
  boxes: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  box: {
    flex: 1,
    height: 54,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxFilled: {
    borderColor: COLORS.primaryBorder,
    backgroundColor: COLORS.primaryLight,
  },
  boxActive: {
    borderColor: COLORS.primary,
    borderWidth: 1.5,
  },
  boxError: {
    borderColor: COLORS.danger,
    borderWidth: 1.5,
    backgroundColor: COLORS.dangerLight,
  },
  digit: {
    ...TYPOGRAPHY.title,
    fontVariant: ['tabular-nums'],
  },
  input: {
    ...StyleSheet.absoluteFill,
    opacity: 0.02,
    color: 'transparent',
  },
  error: {
    ...TYPOGRAPHY.caption,
    color: COLORS.dangerDark,
  },
});
