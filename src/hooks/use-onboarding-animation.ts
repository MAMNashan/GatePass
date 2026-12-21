import { useCallback, useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, ViewStyle } from 'react-native';

const ENTRANCE_DURATION_MS = 520;
const ENTRANCE_STAGGER_MS = 90;
const RIPPLE_CYCLE_MS = 2800;
const FLOAT_HALF_CYCLE_MS = 1800;
const TAP_RIPPLE_DURATION_MS = 680;

type AnimatedStyle = Animated.WithAnimatedValue<ViewStyle>;

export interface OnboardingAnimation {
  brandStyle: AnimatedStyle;
  heroStyle: AnimatedStyle;
  chipStyle: AnimatedStyle;
  welcomeStyle: AnimatedStyle;
  copyStyle: AnimatedStyle;
  ctaStyle: AnimatedStyle;
  primaryRippleStyle: AnimatedStyle;
  secondaryRippleStyle: AnimatedStyle;
  tapRippleStyle: AnimatedStyle;
  coreFloatStyle: AnimatedStyle;
  heroPressStyle: AnimatedStyle;
  chipBounceStyle: AnimatedStyle;
  triggerHeroPulse: () => void;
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

function buildRippleLoop(value: Animated.Value, delayMs: number) {
  return Animated.sequence([
    Animated.delay(delayMs),
    Animated.loop(
      Animated.sequence([
        Animated.timing(value, {
          toValue: 1,
          duration: RIPPLE_CYCLE_MS,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(value, {
          toValue: 0,
          duration: 0,
          useNativeDriver: true,
        }),
      ]),
    ),
  ]);
}

/**
 * Choreographed entrance (brand → hero rings → verified chip → welcome text →
 * copy → CTA dock), calm ambient motion (staggered radar ripples + subtle core
 * float), and tactile tap feedback on the verified shield. Respects the system
 * "Reduce Motion" setting.
 */
export function useOnboardingAnimation(): OnboardingAnimation {
  const brand = useRef(new Animated.Value(0)).current;
  const hero = useRef(new Animated.Value(0)).current;
  const chip = useRef(new Animated.Value(0)).current;
  const welcome = useRef(new Animated.Value(0)).current;
  const copy = useRef(new Animated.Value(0)).current;
  const cta = useRef(new Animated.Value(0)).current;

  const primaryRipple = useRef(new Animated.Value(0)).current;
  const secondaryRipple = useRef(new Animated.Value(0)).current;
  const coreFloat = useRef(new Animated.Value(0)).current;

  const heroPress = useRef(new Animated.Value(1)).current;
  const chipBounce = useRef(new Animated.Value(1)).current;
  const tapRipple = useRef(new Animated.Value(0)).current;

  const reduceMotionRef = useRef(false);
  const pulseAnimationRef = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    let isMounted = true;
    let running: Animated.CompositeAnimation | null = null;
    const stages = [brand, hero, chip, welcome, copy, cta];

    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then(reduceMotion => {
        if (!isMounted) {
          return;
        }
        reduceMotionRef.current = reduceMotion;

        if (reduceMotion) {
          stages.forEach(stage => stage.setValue(1));
          return;
        }

        const entrance = Animated.stagger(ENTRANCE_STAGGER_MS, [
          Animated.timing(brand, {
            toValue: 1,
            duration: ENTRANCE_DURATION_MS,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.spring(hero, {
            toValue: 1,
            tension: 58,
            friction: 9,
            useNativeDriver: true,
          }),
          Animated.spring(chip, {
            toValue: 1,
            tension: 70,
            friction: 9,
            useNativeDriver: true,
          }),
          Animated.timing(welcome, {
            toValue: 1,
            duration: ENTRANCE_DURATION_MS,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(copy, {
            toValue: 1,
            duration: ENTRANCE_DURATION_MS,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(cta, {
            toValue: 1,
            duration: ENTRANCE_DURATION_MS,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ]);

        const ambient = Animated.parallel([
          buildRippleLoop(primaryRipple, 250),
          buildRippleLoop(secondaryRipple, 250 + RIPPLE_CYCLE_MS / 2),
          Animated.loop(
            Animated.sequence([
              Animated.timing(coreFloat, {
                toValue: 1,
                duration: FLOAT_HALF_CYCLE_MS,
                easing: Easing.inOut(Easing.sin),
                useNativeDriver: true,
              }),
              Animated.timing(coreFloat, {
                toValue: 0,
                duration: FLOAT_HALF_CYCLE_MS,
                easing: Easing.inOut(Easing.sin),
                useNativeDriver: true,
              }),
            ]),
          ),
        ]);

        running = Animated.parallel([entrance, ambient]);
        running.start();
      });

    return () => {
      isMounted = false;
      running?.stop();
      pulseAnimationRef.current?.stop();
    };
  }, [
    brand,
    hero,
    chip,
    welcome,
    copy,
    cta,
    primaryRipple,
    secondaryRipple,
    coreFloat,
  ]);

  const triggerHeroPulse = useCallback(() => {
    if (reduceMotionRef.current) {
      return;
    }

    pulseAnimationRef.current?.stop();
    tapRipple.setValue(0);

    const pulse = Animated.parallel([
      Animated.sequence([
        Animated.timing(heroPress, {
          toValue: 0.94,
          duration: 110,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.spring(heroPress, {
          toValue: 1,
          tension: 120,
          friction: 7,
          useNativeDriver: true,
        }),
      ]),
      Animated.sequence([
        Animated.timing(chipBounce, {
          toValue: 1.05,
          duration: 150,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.spring(chipBounce, {
          toValue: 1,
          tension: 130,
          friction: 8,
          useNativeDriver: true,
        }),
      ]),
      Animated.timing(tapRipple, {
        toValue: 1,
        duration: TAP_RIPPLE_DURATION_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);

    pulseAnimationRef.current = pulse;
    pulse.start();
  }, [heroPress, chipBounce, tapRipple]);

  return {
    brandStyle: {
      opacity: brand,
      transform: [
        {
          translateY: brand.interpolate({
            inputRange: [0, 1],
            outputRange: [-10, 0],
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
            outputRange: [0.88, 1],
          }),
        },
      ],
    },
    chipStyle: {
      opacity: chip,
      transform: [
        {
          translateY: chip.interpolate({
            inputRange: [0, 1],
            outputRange: [10, 0],
          }),
        },
        {
          scale: chip.interpolate({
            inputRange: [0, 1],
            outputRange: [0.92, 1],
          }),
        },
      ],
    },
    welcomeStyle: fadeUp(welcome, 12),
    copyStyle: fadeUp(copy, 16),
    ctaStyle: fadeUp(cta, 18),
    primaryRippleStyle: {
      opacity: primaryRipple.interpolate({
        inputRange: [0, 0.2, 1],
        outputRange: [0, 0.38, 0],
      }),
      transform: [
        {
          scale: primaryRipple.interpolate({
            inputRange: [0, 1],
            outputRange: [0.86, 1.2],
          }),
        },
      ],
    },
    secondaryRippleStyle: {
      opacity: secondaryRipple.interpolate({
        inputRange: [0, 0.2, 1],
        outputRange: [0, 0.28, 0],
      }),
      transform: [
        {
          scale: secondaryRipple.interpolate({
            inputRange: [0, 1],
            outputRange: [0.86, 1.2],
          }),
        },
      ],
    },
    tapRippleStyle: {
      opacity: tapRipple.interpolate({
        inputRange: [0, 0.15, 1],
        outputRange: [0, 0.55, 0],
      }),
      transform: [
        {
          scale: tapRipple.interpolate({
            inputRange: [0, 1],
            outputRange: [0.76, 1.24],
          }),
        },
      ],
    },
    coreFloatStyle: {
      transform: [
        {
          translateY: coreFloat.interpolate({
            inputRange: [0, 1],
            outputRange: [0, -4],
          }),
        },
        {
          scale: coreFloat.interpolate({
            inputRange: [0, 1],
            outputRange: [1, 1.022],
          }),
        },
      ],
    },
    heroPressStyle: {
      transform: [{ scale: heroPress }],
    },
    chipBounceStyle: {
      transform: [{ scale: chipBounce }],
    },
    triggerHeroPulse,
  };
}
