import React, { useCallback, useId, useRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import {
  COLORS,
  GLASS,
  GLOW_SHADOW,
  RADIUS,
  SPACING,
} from '../constants/theme';
import { Icon, IconName } from './icon';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const PRESSED_SCALE = 0.97;

type AppButtonVariant =
  | 'glass'
  | 'primary'
  | 'secondary'
  | 'danger'
  | 'outline'
  | 'ghost'
  | 'light';

type AppButtonSize = 'sm' | 'md' | 'lg';

interface AppButtonProps {
  label: string;
  onPress: () => void;
  variant?: AppButtonVariant;
  size?: AppButtonSize;
  icon?: IconName;
  /** Overrides the text/icon colour, e.g. for the light button on a green screen. */
  tintColor?: string;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

const TEXT_COLORS: Record<AppButtonVariant, string> = {
  glass: COLORS.white,
  primary: COLORS.white,
  secondary: COLORS.white,
  danger: COLORS.white,
  outline: COLORS.textPrimary,
  ghost: COLORS.primary,
  light: COLORS.dangerDark,
};

export function AppButton({
  label,
  onPress,
  variant = 'primary',
  size = 'lg',
  icon,
  tintColor,
  disabled = false,
  loading = false,
  style,
  accessibilityLabel,
}: AppButtonProps) {
  const isDisabled = disabled || loading;
  const textColor = tintColor ?? TEXT_COLORS[variant];
  const iconSize = size === 'sm' ? 16 : size === 'lg' ? 22 : 18;
  const isGlass = variant === 'glass';
  const pressProgress = useRef(new Animated.Value(0)).current;

  // Spring the button down on touch and back up on release.
  const animatePress = useCallback(
    (toValue: 0 | 1) => {
      Animated.spring(pressProgress, {
        toValue,
        speed: 40,
        bounciness: toValue === 0 ? 8 : 0,
        useNativeDriver: true,
      }).start();
    },
    [pressProgress],
  );
  const handlePressIn = useCallback(() => animatePress(1), [animatePress]);
  const handlePressOut = useCallback(() => animatePress(0), [animatePress]);

  const pressStyle = {
    opacity: isDisabled
      ? 0.5
      : pressProgress.interpolate({
          inputRange: [0, 1],
          // Glass shows its own darker overlay, so it stays fully opaque.
          outputRange: [1, isGlass ? 1 : 0.85],
        }),
    transform: [
      {
        scale: pressProgress.interpolate({
          inputRange: [0, 1],
          outputRange: [1, PRESSED_SCALE],
        }),
      },
    ],
  };

  const content = loading ? (
    <ActivityIndicator size="small" color={textColor} />
  ) : (
    <View style={styles.content}>
      {icon ? <Icon name={icon} size={iconSize} color={textColor} /> : null}
      <Text
        numberOfLines={1}
        style={[styles.text, textSizeStyles[size], { color: textColor }]}
      >
        {label}
      </Text>
    </View>
  );

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={[
        styles.base,
        sizeStyles[size],
        variantStyles[variant],
        style,
        pressStyle,
      ]}
    >
      {({ pressed }) => (
        <>
          {isGlass ? (
            <GlassBackground isPressed={pressed && !isDisabled} />
          ) : null}
          {content}
        </>
      )}
    </AnimatedPressable>
  );
}

/**
 * Glass layers drawn with SVG (no native blur dependency): a royal-blue
 * gradient, a translucent white sheen on the top half, a semi-transparent
 * highlight border and a darker overlay while pressed.
 */
function GlassBackground({ isPressed }: { isPressed: boolean }) {
  // useId() returns ":r0:"-style ids, which are not valid in SVG url(#id).
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const baseId = `glassBase${id}`;
  const sheenId = `glassSheen${id}`;

  return (
    <View pointerEvents="none" style={styles.glassClip}>
      <Svg width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={baseId} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={GLASS.gradientStart} />
            <Stop offset="0.55" stopColor={GLASS.gradientMid} />
            <Stop offset="1" stopColor={GLASS.gradientEnd} />
          </LinearGradient>
          <LinearGradient id={sheenId} x1="0" y1="0" x2="0" y2="1">
            <Stop
              offset="0"
              stopColor={GLASS.sheen}
              stopOpacity={GLASS.sheenOpacity}
            />
            <Stop offset="1" stopColor={GLASS.sheen} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${baseId})`} />
        <Rect width="100%" height="52%" fill={`url(#${sheenId})`} />
      </Svg>
      <View style={styles.glassHighlight} />
      {isPressed ? <View style={styles.glassPressed} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
  },
  glassClip: {
    ...StyleSheet.absoluteFill,
    // Sits inside the 1px highlight border.
    borderRadius: RADIUS.lg - 1,
    overflow: 'hidden',
  },
  glassHighlight: {
    position: 'absolute',
    top: 0,
    left: SPACING.lg,
    right: SPACING.lg,
    height: 1,
    backgroundColor: GLASS.innerHighlight,
  },
  glassPressed: {
    ...StyleSheet.absoluteFill,
    backgroundColor: GLASS.pressedOverlay,
  },
  text: {
    fontWeight: '700',
    letterSpacing: 0.1,
  },
});

const sizeStyles = StyleSheet.create({
  sm: {
    minHeight: 36,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderRadius: RADIUS.md,
  },
  md: {
    minHeight: 48,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
  },
  lg: {
    minHeight: 56,
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.lg,
    borderRadius: RADIUS.md,
  },
});

const textSizeStyles = StyleSheet.create({
  sm: { fontSize: 13 },
  md: { fontSize: 15 },
  lg: { fontSize: 17, fontWeight: '700', letterSpacing: 0.2 },
});

const variantStyles = StyleSheet.create({
  glass: {
    // Shadow sits on the outer view; the gradient is clipped inside it.
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: GLASS.border,
    backgroundColor: COLORS.primary,
    ...GLOW_SHADOW,
  },
  primary: {
    backgroundColor: COLORS.primary,
  },
  secondary: {
    backgroundColor: COLORS.brandNavy,
  },
  danger: {
    backgroundColor: COLORS.danger,
  },
  outline: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  ghost: {
    backgroundColor: COLORS.primaryLight,
  },
  light: {
    backgroundColor: COLORS.white,
  },
});
