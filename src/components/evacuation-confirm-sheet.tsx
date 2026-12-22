import React from 'react';
import { Animated, StyleSheet, Text, TextInput, View } from 'react-native';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import {
  EVACUATION_PASSCODE_LENGTH,
  useEvacuationConfirm,
} from '../hooks/use-evacuation-confirm';
import { useShakeAnimation } from '../hooks/use-shake-animation';
import { AppButton } from './app-button';
import { BottomSheet } from './bottom-sheet';
import { Icon } from './icon';

interface EvacuationConfirmSheetProps {
  visible: boolean;
  onConfirm: () => Promise<void> | void;
  onCancel: () => void;
  expectedPasscode?: string;
  testID?: string;
}

/**
 * Confirmation sheet requiring a 4-digit manager passcode before broadcasting
 * an emergency evacuation alarm.
 */
export function EvacuationConfirmSheet({
  visible,
  onConfirm,
  onCancel,
  expectedPasscode,
  testID = 'evacuation-confirm-sheet',
}: EvacuationConfirmSheetProps) {
  const {
    passcode,
    error,
    isSubmitting,
    expectedPasscode: activePasscode,
    updatePasscode,
    submit,
    cancel,
  } = useEvacuationConfirm({
    visible,
    onConfirm,
    onCancel,
    expectedPasscode,
  });
  const { shakeStyle, shake } = useShakeAnimation();

  const digits = Array.from(
    { length: EVACUATION_PASSCODE_LENGTH },
    (_, index) => passcode[index] ?? '',
  );

  const handleConfirmPress = async () => {
    const confirmed = await submit();
    if (!confirmed) {
      shake();
    }
  };

  return (
    <BottomSheet visible={visible} onClose={cancel} testID={testID}>
      <View style={styles.header}>
        <View style={styles.icon}>
          <Icon name="siren" size={24} color={COLORS.danger} />
        </View>
        <Text accessibilityRole="header" style={styles.title}>
          Confirm Evacuation
        </Text>
        <Text style={styles.message}>
          Enter the 4-digit manager passcode to trigger a site-wide emergency
          evacuation alert.
        </Text>
      </View>

      <Animated.View style={[styles.passcodeBlock, shakeStyle]}>
        <View style={styles.inputContainer}>
          <View style={styles.boxes}>
            {digits.map((digit, index) => (
              <View
                key={index}
                style={[
                  styles.box,
                  digit ? styles.boxFilled : null,
                  !error && index === passcode.length ? styles.boxActive : null,
                  error ? styles.boxError : null,
                ]}
                accessible={false}
              >
                <Text style={styles.digit}>{digit ? '•' : ''}</Text>
              </View>
            ))}
          </View>
          <TextInput
            accessibilityLabel="4-digit evacuation passcode"
            accessibilityHint="Enter the four-digit manager passcode to confirm evacuation"
            keyboardType="number-pad"
            maxLength={EVACUATION_PASSCODE_LENGTH}
            onChangeText={updatePasscode}
            returnKeyType="done"
            secureTextEntry
            value={passcode}
            editable={!isSubmitting}
            style={styles.input}
            caretHidden
          />
        </View>

        {error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        ) : (
          <Text style={styles.hint}>
            Demo manager passcode: {activePasscode}
          </Text>
        )}
      </Animated.View>

      <View style={styles.actions}>
        <AppButton
          label="Confirm Evacuation"
          icon="siren"
          variant="danger"
          size="md"
          loading={isSubmitting}
          disabled={isSubmitting}
          onPress={() => {
            handleConfirmPress().catch(() => undefined);
          }}
        />
        <AppButton
          label="Cancel"
          variant="outline"
          size="md"
          disabled={isSubmitting}
          onPress={cancel}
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
  passcodeBlock: {
    gap: SPACING.sm,
  },
  inputContainer: {
    position: 'relative',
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
    borderColor: COLORS.dangerBorder,
    backgroundColor: COLORS.dangerLight,
  },
  boxActive: {
    borderColor: COLORS.danger,
    borderWidth: 1.5,
  },
  boxError: {
    borderColor: COLORS.dangerDark,
    borderWidth: 1.5,
    backgroundColor: COLORS.dangerLight,
  },
  digit: {
    ...TYPOGRAPHY.title,
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  input: {
    ...StyleSheet.absoluteFill,
    opacity: 0.02,
    color: 'transparent',
  },
  hint: {
    ...TYPOGRAPHY.caption,
    textAlign: 'center',
  },
  error: {
    ...TYPOGRAPHY.caption,
    color: COLORS.dangerDark,
    textAlign: 'center',
    fontWeight: '600',
  },
  actions: {
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
});
