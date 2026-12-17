import { useCallback, useMemo, useRef } from 'react';
import { Animated, Easing, ViewStyle } from 'react-native';

const OFFSETS = [10, -10, 7, -7, 3, 0];
const STEP_MS = 50;

export interface ShakeAnimation {
  shakeStyle: Animated.WithAnimatedValue<ViewStyle>;
  shake: () => void;
}

/** Short horizontal shake, used to signal invalid input. */
export function useShakeAnimation(): ShakeAnimation {
  const offset = useRef(new Animated.Value(0)).current;

  const shake = useCallback(() => {
    offset.setValue(0);
    Animated.sequence(
      OFFSETS.map(toValue =>
        Animated.timing(offset, {
          toValue,
          duration: STEP_MS,
          easing: Easing.linear,
          useNativeDriver: true,
        }),
      ),
    ).start();
  }, [offset]);

  const shakeStyle = useMemo(
    () => ({ transform: [{ translateX: offset }] }),
    [offset],
  );

  return { shakeStyle, shake };
}
