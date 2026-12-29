import { useEffect } from 'react';
import { BackHandler } from 'react-native';

/** Runs `onBack` for the Android back button instead of leaving the app. */
export function useHardwareBack(onBack: () => void): void {
  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        onBack();
        return true;
      },
    );
    return () => subscription.remove();
  }, [onBack]);
}
