import { useWindowDimensions } from 'react-native';
import { SPACING } from '../constants/theme';
import { VISITOR_CONFIG } from '../constants/visitor-config';

export interface TabletLayoutMetrics {
  width: number;
  height: number;
  isTablet: boolean;
  isLandscape: boolean;
  isTabletLandscape: boolean;
  maxContentWidth: number;
  horizontalPadding: number;
  sectionGap: number;
  cardPadding: number;
  minTouchTarget: number;
  columns: 1 | 2;
}

/**
 * Responsive layout hook built on `useWindowDimensions`.
 * Provides tablet breakpoint detection, landscape detection, centered max-width
 * bounds, column counts, and kiosk-sized touch target minimums.
 */
export function useTabletLayout(): TabletLayoutMetrics {
  const { width, height } = useWindowDimensions();
  const isTablet = width >= VISITOR_CONFIG.TABLET_MIN_WIDTH;
  const isLandscape = width > height;
  const isTabletLandscape = isTablet && isLandscape;

  return {
    width,
    height,
    isTablet,
    isLandscape,
    isTabletLandscape,
    maxContentWidth: isTablet ? VISITOR_CONFIG.KIOSK_MAX_WIDTH : width,
    horizontalPadding: isTablet ? SPACING.xl : SPACING.lg,
    sectionGap: isTablet ? SPACING.lg : SPACING.md,
    cardPadding: isTablet ? SPACING.xl : SPACING.lg,
    minTouchTarget: isTablet ? 52 : 48,
    columns: isTablet ? 2 : 1,
  };
}
