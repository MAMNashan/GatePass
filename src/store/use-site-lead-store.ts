import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { SiteLeadQueuedAction } from '../types/site-lead';

const STORAGE_KEY = 'gatepass-site-lead-queue';
const MAX_QUEUED_ACTIONS = 200;

export interface SiteLeadQueueState {
  queuedActions: SiteLeadQueuedAction[];
  lastSyncError: string | null;

  enqueueAction: (item: SiteLeadQueuedAction) => void;
  removeQueuedAction: (id: string) => void;
  setQueuedActions: (items: SiteLeadQueuedAction[]) => void;
  setLastSyncError: (error: string | null) => void;
  resetSiteLeadQueue: () => void;
}

export const useSiteLeadStore = create<SiteLeadQueueState>()(
  persist(
    set => ({
      queuedActions: [],
      lastSyncError: null,

      enqueueAction: item =>
        set(state => ({
          queuedActions: [
            item,
            ...state.queuedActions.filter(existing => existing.id !== item.id),
          ].slice(0, MAX_QUEUED_ACTIONS),
        })),

      removeQueuedAction: id =>
        set(state => ({
          queuedActions: state.queuedActions.filter(item => item.id !== id),
        })),

      setQueuedActions: items =>
        set({
          queuedActions: items.slice(0, MAX_QUEUED_ACTIONS),
        }),

      setLastSyncError: error => set({ lastSyncError: error }),

      resetSiteLeadQueue: () =>
        set({
          queuedActions: [],
          lastSyncError: null,
        }),
    }),
    {
      name: STORAGE_KEY,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: state => ({
        queuedActions: state.queuedActions,
      }),
    },
  ),
);
