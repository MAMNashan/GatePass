import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text } from 'react-native';
import { COLORS } from '../constants/theme';
import { GatePassLogo } from './gate-pass-logo';

/** Must match the logo size in ios/GatePass/LaunchScreen.storyboard. */
export const SPLASH_LOGO_SIZE = 112;

interface AnimatedSplashScreenProps {
  /** True once the app is ready (saved data loaded). */
  isReady: boolean;
  onAnimationComplete: () => void;
}

export function AnimatedSplashScreen({
  isReady,
  onAnimationComplete,
}: AnimatedSplashScreenProps) {
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const logoScale = useRef(new Animated.Value(0.8)).current;
  const textIn = useRef(new Animated.Value(0)).current;
  const exit = useRef(new Animated.Value(0)).current;
  const [entranceComplete, setEntranceComplete] = useState(false);

  useEffect(() => {
    const entranceAnimation = Animated.sequence([
      Animated.parallel([
        Animated.timing(logoOpacity, {
          toValue: 1,
          duration: 800,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(logoScale, {
          toValue: 1,
          duration: 800,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
      Animated.timing(textIn, {
        toValue: 1,
        duration: 600,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);

    entranceAnimation.start(({ finished }) => {
      if (finished) {
        setEntranceComplete(true);
      }
    });

    return () => entranceAnimation.stop();
  }, [logoOpacity, logoScale, textIn]);

  useEffect(() => {
    if (!isReady || !entranceComplete) {
      return;
    }

    Animated.timing(exit, {
      toValue: 1,
      duration: 250,
      easing: Easing.in(Easing.quad),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) {
        onAnimationComplete();
      }
    });
  }, [entranceComplete, exit, isReady, onAnimationComplete]);

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityLabel="GatePass is loading"
      style={[
        styles.container,
        {
          opacity: exit.interpolate({
            inputRange: [0, 1],
            outputRange: [1, 0],
          }),
        },
      ]}
    >
      <Animated.View
        style={{
          opacity: logoOpacity,
          transform: [{ scale: logoScale }],
        }}
      >
        <GatePassLogo size={SPLASH_LOGO_SIZE} />
      </Animated.View>

      {/* Absolutely positioned so the logo stays exactly centred, like the native screen */}
      <Animated.View
        style={[
          styles.textBlock,
          {
            opacity: textIn,
            transform: [
              {
                translateY: textIn.interpolate({
                  inputRange: [0, 1],
                  outputRange: [12, 0],
                }),
              },
            ],
          },
        ]}
      >
        <Text style={styles.name}>
          GATE<Text style={styles.nameAccent}>PASS</Text>
        </Text>
        <Text style={styles.tagline}>SMART SITE ACCESS</Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFill,
    backgroundColor: COLORS.brandNavy,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 100,
  },
  textBlock: {
    position: 'absolute',
    top: '50%',
    marginTop: SPLASH_LOGO_SIZE / 2 + 20,
    alignItems: 'center',
    gap: 6,
  },
  name: {
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: 1.2,
    color: COLORS.white,
  },
  nameAccent: {
    color: COLORS.brandCyan,
  },
  tagline: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 2,
    textTransform: 'uppercase',
    color: COLORS.textOnDarkMuted,
  },
});
