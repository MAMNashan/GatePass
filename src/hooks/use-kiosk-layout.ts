import { useTabletLayout } from './use-tablet-layout';

export interface KioskLayout {
  width: number;
  height: number;
  isTablet: boolean;
  isLandscape: boolean;
  maxWidth: number;
}

/** Shared kiosk layout helper backed by `useTabletLayout`. */
export function useKioskLayout(): KioskLayout {
  const layout = useTabletLayout();
  return {
    width: layout.width,
    height: layout.height,
    isTablet: layout.isTablet,
    isLandscape: layout.isLandscape,
    maxWidth: layout.maxContentWidth,
  };
}
