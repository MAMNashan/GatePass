import React, { ReactNode, useEffect, useId, useRef } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import {
  COLORS,
  GLASS_SHEET,
  RADIUS,
  SHEET_SHADOW,
  SPACING,
  TYPOGRAPHY,
} from '../constants/theme';
import { Icon } from './icon';

interface BottomSheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  testID?: string;
}

/**
 * Floating glass bottom sheet built on RN Modal: translucent surface with a
 * cool tint sheen, bright edge, close button and a spring entrance.
 */
export function BottomSheet({
  visible,
  onClose,
  title,
  children,
  testID,
}: BottomSheetProps) {
  const insets = useSafeAreaInsets();
  const entrance = useRef(new Animated.Value(0)).current;
  // useId() returns ":r0:"-style ids, which are not valid in SVG url(#id).
  const tintId = `sheetTint${useId().replace(/[^a-zA-Z0-9]/g, '')}`;

  useEffect(() => {
    if (!visible) {
      entrance.setValue(0);
      return;
    }
    const animation = Animated.spring(entrance, {
      toValue: 1,
      speed: 16,
      bounciness: 5,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [entrance, visible]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.root}
        testID={testID}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close sheet"
          onPress={onClose}
          style={styles.scrim}
        />
        <Animated.View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            {
              marginBottom: Math.max(insets.bottom, SPACING.md),
              opacity: entrance,
              transform: [
                {
                  translateY: entrance.interpolate({
                    inputRange: [0, 1],
                    outputRange: [48, 0],
                  }),
                },
                {
                  scale: entrance.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0.96, 1],
                  }),
                },
              ],
            },
          ]}
        >
          {/* Glass layers, clipped to the rounded card. */}
          <View pointerEvents="none" style={styles.glassClip}>
            <Svg width="100%" height="100%" preserveAspectRatio="none">
              <Defs>
                <LinearGradient id={tintId} x1="0" y1="0" x2="0" y2="1">
                  <Stop
                    offset="0"
                    stopColor={GLASS_SHEET.tint}
                    stopOpacity={GLASS_SHEET.tintOpacity}
                  />
                  <Stop
                    offset="0.45"
                    stopColor={GLASS_SHEET.tint}
                    stopOpacity={0}
                  />
                </LinearGradient>
              </Defs>
              <Rect width="100%" height="100%" fill={`url(#${tintId})`} />
            </Svg>
          </View>

          <View style={styles.header}>
            <View style={styles.handle} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              onPress={onClose}
              hitSlop={10}
              style={({ pressed }) => [
                styles.closeButton,
                pressed && styles.pressed,
              ]}
            >
              <Icon
                name="x"
                size={16}
                color={COLORS.textSecondary}
                strokeWidth={2.4}
              />
            </Pressable>
          </View>

          {title ? (
            <Text accessibilityRole="header" style={styles.title}>
              {title}
            </Text>
          ) : null}
          {children}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  scrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: COLORS.overlayScrim,
  },
  sheet: {
    marginHorizontal: SPACING.md,
    borderRadius: GLASS_SHEET.radius,
    borderWidth: 1,
    borderColor: GLASS_SHEET.border,
    backgroundColor: GLASS_SHEET.surface,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.lg,
    gap: SPACING.md,
    ...SHEET_SHADOW,
  },
  glassClip: {
    ...StyleSheet.absoluteFill,
    borderRadius: GLASS_SHEET.radius - 1,
    overflow: 'hidden',
  },
  header: {
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.borderStrong,
  },
  closeButton: {
    position: 'absolute',
    right: -SPACING.xs,
    top: SPACING.xs,
    width: 30,
    height: 30,
    borderRadius: RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GLASS_SHEET.closeButton,
  },
  pressed: {
    opacity: 0.6,
  },
  title: {
    ...TYPOGRAPHY.heading,
  },
});
