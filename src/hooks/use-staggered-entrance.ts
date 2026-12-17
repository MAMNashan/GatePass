import { useEffect, useMemo, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, ViewStyle } from 'react-native';

const DURATION_MS = 520;
const STAGGER_MS = 90;
const DISTANCE = 14;

export type EntranceStyle = Animated.WithAnimatedValue<ViewStyle>;

/**
 * Fades and slides `count` sections up one after another on mount.
 * Shows everything immediately when the system "Reduce Motion" is on.
 */
export function useStaggeredEntrance(count: number): EntranceStyle[] {
  const values = useRef<Animated.Value[]>(
    Array.from({ length: count }, () => new Animated.Value(0)),
  ).current;

  useEffect(() => {
    let isMounted = true;
    let running: Animated.CompositeAnimation | null = null;

    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then(reduceMotion => {
        if (!isMounted) {
          return;
        }
        if (reduceMotion) {
          values.forEach(value => value.setValue(1));
          return;
        }
        running = Animated.stagger(
          STAGGER_MS,
          values.map(value =>
            Animated.timing(value, {
              toValue: 1,
              duration: DURATION_MS,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: true,
            }),
          ),
        );
        running.start();
      });

    return () => {
      isMounted = false;
      running?.stop();
    };
  }, [values]);

  return useMemo(
    () =>
      values.map(value => ({
        opacity: value,
        transform: [
          {
            translateY: value.interpolate({
              inputRange: [0, 1],
              outputRange: [DISTANCE, 0],
            }),
          },
        ],
      })),
    [values],
  );
}
