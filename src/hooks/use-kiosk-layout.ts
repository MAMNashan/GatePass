import { useWindowDimensions } from 'react-native';
import { VISITOR_CONFIG } from '../constants/visitor-config';

export interface KioskLayout {
  width: number;
  isTablet: boolean;
  maxWidth: number;
}

/** Shared responsive helper: tablet kiosk mode at width >= 768, phone below. */
export function useKioskLayout(): KioskLayout {
  const { width } = useWindowDimensions();
  const isTablet = width >= VISITOR_CONFIG.TABLET_MIN_WIDTH;
  return {
    width,
    isTablet,
    maxWidth: VISITOR_CONFIG.KIOSK_MAX_WIDTH,
  };
}
