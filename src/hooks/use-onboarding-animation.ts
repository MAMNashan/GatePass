import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, ViewStyle } from 'react-native';

const ENTRANCE_DURATION_MS = 560;
const ENTRANCE_STAGGER_MS = 110;
const RIPPLE_DURATION_MS = 1400;

type AnimatedStyle = Animated.WithAnimatedValue<ViewStyle>;

export interface OnboardingAnimation {
  brandStyle: AnimatedStyle;
  heroStyle: AnimatedStyle;
  copyStyle: AnimatedStyle;
  ctaStyle: AnimatedStyle;
  rippleStyle: AnimatedStyle;
}

function fadeUp(value: Animated.Value, distance: number): AnimatedStyle {
  return {
    opacity: value,
    transform: [
      {
        translateY: value.interpolate({
          inputRange: [0, 1],
          outputRange: [distance, 0],
        }),
      },
    ],
  };
}

/**
 * Staggered entrance (logo → hero → copy → CTA) plus a slow ripple around
 * the hero badge. Respects the system "Reduce Motion" setting.
 */
export function useOnboardingAnimation(): OnboardingAnimation {
  const brand = useRef(new Animated.Value(0)).current;
  const hero = useRef(new Animated.Value(0)).current;
  const copy = useRef(new Animated.Value(0)).current;
  const cta = useRef(new Animated.Value(0)).current;
  const ripple = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let isMounted = true;
    let running: Animated.CompositeAnimation | null = null;
    const stages = [brand, hero, copy, cta];

    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then(reduceMotion => {
        if (!isMounted) {
          return;
        }
        if (reduceMotion) {
          stages.forEach(stage => stage.setValue(1));
          return;
        }

        running = Animated.parallel([
          Animated.stagger(
            ENTRANCE_STAGGER_MS,
            stages.map(stage =>
              Animated.timing(stage, {
                toValue: 1,
                duration: ENTRANCE_DURATION_MS,
                easing: Easing.out(Easing.cubic),
                useNativeDriver: true,
              }),
            ),
          ),
          Animated.loop(
            Animated.sequence([
              Animated.timing(ripple, {
                toValue: 1,
                duration: RIPPLE_DURATION_MS,
                easing: Easing.inOut(Easing.quad),
                useNativeDriver: true,
              }),
              Animated.timing(ripple, {
                toValue: 0,
                duration: RIPPLE_DURATION_MS,
                easing: Easing.inOut(Easing.quad),
                useNativeDriver: true,
              }),
            ]),
          ),
        ]);
        running.start();
      });

    return () => {
      isMounted = false;
      running?.stop();
    };
  }, [brand, hero, copy, cta, ripple]);

  return {
    brandStyle: {
      opacity: brand,
      transform: [
        {
          translateY: brand.interpolate({
            inputRange: [0, 1],
            outputRange: [-12, 0],
          }),
        },
        {
          scale: brand.interpolate({
            inputRange: [0, 1],
            outputRange: [0.96, 1],
          }),
        },
      ],
    },
    heroStyle: {
      opacity: hero,
      transform: [
        {
          scale: hero.interpolate({
            inputRange: [0, 1],
            outputRange: [0.92, 1],
          }),
        },
      ],
    },
    copyStyle: fadeUp(copy, 16),
    ctaStyle: fadeUp(cta, 16),
    rippleStyle: {
      opacity: ripple.interpolate({
        inputRange: [0, 1],
        outputRange: [0.12, 0.32],
      }),
      transform: [
        {
          scale: ripple.interpolate({
            inputRange: [0, 1],
            outputRange: [0.96, 1.12],
          }),
        },
      ],
    },
  };
}
