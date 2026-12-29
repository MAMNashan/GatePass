import React, { useEffect } from 'react';
import {
  AccessibilityInfo,
  AppState,
  Modal,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { APP_CONFIG } from '../constants/config';
import { COLORS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { formatTime } from '../utils/date-formatter';
import { AppButton } from './app-button';
import { Icon } from './icon';

interface EvacuationAllClearProps {
  endedAt: number;
  onDone: () => void;
}

/** Green screen between the red alert and the normal app. */
export function EvacuationAllClear({
  endedAt,
  onDone,
}: EvacuationAllClearProps) {
  // Only counts down while the app is open, so a phone in a pocket still shows
  // the all-clear when it is taken out.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const start = () => {
      clearTimeout(timer);
      timer = setTimeout(onDone, APP_CONFIG.ALL_CLEAR_VISIBLE_MS);
    };
    if (AppState.currentState !== 'background') {
      start();
    }
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') {
        start();
      } else {
        clearTimeout(timer);
      }
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [onDone]);

  useEffect(() => {
    AccessibilityInfo.announceForAccessibility('All clear. Evacuation ended.');
  }, []);

  return (
    <Modal
      visible
      animationType="fade"
      statusBarTranslucent
      presentationStyle="fullScreen"
      onRequestClose={onDone}
    >
      <StatusBar barStyle="light-content" />
      <SafeAreaView style={styles.screen} testID="evacuation-all-clear">
        <View style={styles.circle}>
          <Icon
            name="check"
            size={48}
            color={COLORS.successDark}
            strokeWidth={3}
          />
        </View>
        <Text accessibilityRole="header" style={styles.title}>
          All clear
        </Text>
        <Text style={styles.message}>
          Your site manager ended the evacuation.
        </Text>
        <Text style={styles.time}>{`Ended at ${formatTime(endedAt)}`}</Text>
        <AppButton
          label="Continue"
          variant="light"
          size="lg"
          tintColor={COLORS.successDark}
          onPress={onDone}
          style={styles.button}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.xl,
    gap: SPACING.md,
    backgroundColor: COLORS.successDark,
  },
  circle: {
    width: 104,
    height: 104,
    borderRadius: 52,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.md,
    backgroundColor: COLORS.white,
  },
  title: {
    ...TYPOGRAPHY.display,
    fontSize: 34,
    lineHeight: 40,
    color: COLORS.white,
    textTransform: 'uppercase',
  },
  message: {
    ...TYPOGRAPHY.heading,
    color: COLORS.white,
    textAlign: 'center',
  },
  time: {
    ...TYPOGRAPHY.body,
    color: COLORS.white,
  },
  button: {
    alignSelf: 'stretch',
    marginTop: SPACING.lg,
  },
});
