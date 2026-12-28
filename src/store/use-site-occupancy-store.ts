import { create } from 'zustand';
import { SiteOccupancy } from '../types/gatepass';

interface SiteOccupancyState {
  /** Latest known site totals, or null before any have been received. */
  occupancy: SiteOccupancy | null;
  /** Applies totals unless newer ones are already shown. */
  receiveOccupancy: (occupancy: SiteOccupancy) => void;
  resetOccupancy: () => void;
}

function isOlder(next: SiteOccupancy, current: SiteOccupancy): boolean {
  return next.asOf === current.asOf
    ? next.countedAt < current.countedAt
    : next.asOf < current.asOf;
}

/**
 * Site-wide totals only, never who they are. In memory: the broker retains the
 * latest message and sends it again on every subscribe.
 */
export const useSiteOccupancyStore = create<SiteOccupancyState>()(set => ({
  occupancy: null,
  receiveOccupancy: next =>
    set(state =>
      state.occupancy && isOlder(next, state.occupancy)
        ? state
        : { occupancy: next },
    ),
  resetOccupancy: () => set({ occupancy: null }),
}));
