import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { MarkSafeQueueItem, MarkSafeQueueItemStatus } from '../types/gatepass';

export const MARK_SAFE_QUEUE_STORAGE_KEY = 'gatepass-mark-safe-queue';
export const MAX_MARK_SAFE_QUEUE_ITEMS = 100;

export interface EnqueueMarkSafeInput {
  alarmId: string;
  workerId: string;
  workerName?: string;
  timestamp?: number;
  initialStatus?: MarkSafeQueueItemStatus;
  lastError?: string | null;
}

export interface EnqueueMarkSafeResult {
  item: MarkSafeQueueItem;
  deduplicated: boolean;
}

export interface MarkSafeQueueState {
  items: MarkSafeQueueItem[];
  isFlushing: boolean;
  hasHydrated: boolean;

  enqueue: (input: EnqueueMarkSafeInput) => EnqueueMarkSafeResult;
  markSent: (id: string, sentAt?: number) => void;
  markPending: (
    id: string,
    options?: {
      error?: string | null;
      attemptedAt?: number;
      incrementAttempts?: boolean;
    },
  ) => void;
  markFailed: (id: string, error: string, attemptedAt?: number) => void;
  prepareRetry: (id: string) => MarkSafeQueueItem | null;
  getItemByAlarmAndWorker: (
    alarmId: string,
    workerId: string,
  ) => MarkSafeQueueItem | undefined;
  setIsFlushing: (flushing: boolean) => void;
  clearQueue: () => void;
}

export function buildMarkSafeQueueKey(
  alarmId: string,
  workerId: string,
): string {
  return `${alarmId.trim()}:${workerId.trim()}`;
}

function trimQueueItems(items: MarkSafeQueueItem[]): MarkSafeQueueItem[] {
  if (items.length <= MAX_MARK_SAFE_QUEUE_ITEMS) {
    return items;
  }

  // Always retain unsent items (pending/failed) ahead of older sent items.
  const unsent = items.filter(item => item.status !== 'sent');
  const sent = items.filter(item => item.status === 'sent');
  const remainingSentSlots = Math.max(
    0,
    MAX_MARK_SAFE_QUEUE_ITEMS - unsent.length,
  );
  return [...unsent, ...sent.slice(0, remainingSentSlots)];
}

export const useMarkSafeQueueStore = create<MarkSafeQueueState>()(
  persist(
    (set, get) => ({
      items: [],
      isFlushing: false,
      hasHydrated: false,

      enqueue: input => {
        const alarmId = input.alarmId.trim();
        const workerId = input.workerId.trim();
        const id = buildMarkSafeQueueKey(alarmId, workerId);
        const existing = get().items.find(item => item.id === id);

        if (existing) {
          // Never create duplicates for the same alarmId + workerId.
          if (existing.status === 'sent' || existing.status === 'pending') {
            return { item: existing, deduplicated: true };
          }

          // Re-queue a previously failed entry in place.
          const requeued: MarkSafeQueueItem = {
            ...existing,
            ...(input.workerName ? { workerName: input.workerName } : {}),
            status: input.initialStatus ?? 'pending',
            lastError: input.lastError ?? null,
          };
          set(state => ({
            items: state.items.map(item => (item.id === id ? requeued : item)),
          }));
          return { item: requeued, deduplicated: true };
        }

        const nextItem: MarkSafeQueueItem = {
          id,
          alarmId,
          workerId,
          ...(input.workerName ? { workerName: input.workerName } : {}),
          timestamp: input.timestamp ?? Date.now(),
          status: input.initialStatus ?? 'pending',
          attempts: 0,
          lastAttemptAt: null,
          sentAt: null,
          lastError: input.lastError ?? null,
        };

        set(state => ({
          items: trimQueueItems([nextItem, ...state.items]),
        }));

        return { item: nextItem, deduplicated: false };
      },

      markSent: (id, sentAt = Date.now()) => {
        set(state => ({
          items: state.items.map(item =>
            item.id === id
              ? {
                  ...item,
                  status: 'sent',
                  attempts: item.attempts + 1,
                  lastAttemptAt: sentAt,
                  sentAt,
                  lastError: null,
                }
              : item,
          ),
        }));
      },

      markPending: (id, options = {}) => {
        const attemptedAt = options.attemptedAt ?? Date.now();
        const incrementAttempts = options.incrementAttempts ?? false;
        set(state => ({
          items: state.items.map(item =>
            item.id === id
              ? {
                  ...item,
                  status: 'pending',
                  attempts: incrementAttempts
                    ? item.attempts + 1
                    : item.attempts,
                  lastAttemptAt: incrementAttempts
                    ? attemptedAt
                    : item.lastAttemptAt,
                  lastError:
                    options.error !== undefined
                      ? options.error
                      : item.lastError,
                }
              : item,
          ),
        }));
      },

      markFailed: (id, error, attemptedAt = Date.now()) => {
        set(state => ({
          items: state.items.map(item =>
            item.id === id
              ? {
                  ...item,
                  status: 'failed',
                  attempts: item.attempts + 1,
                  lastAttemptAt: attemptedAt,
                  lastError: error,
                }
              : item,
          ),
        }));
      },

      prepareRetry: id => {
        const target = get().items.find(item => item.id === id);
        if (!target || target.status === 'sent') {
          return target ?? null;
        }
        const updated: MarkSafeQueueItem = {
          ...target,
          status: 'pending',
          attempts: 0,
          lastError: null,
        };
        set(state => ({
          items: state.items.map(item => (item.id === id ? updated : item)),
        }));
        return updated;
      },

      getItemByAlarmAndWorker: (alarmId, workerId) => {
        const id = buildMarkSafeQueueKey(alarmId, workerId);
        return get().items.find(item => item.id === id);
      },

      setIsFlushing: flushing => {
        set({ isFlushing: flushing });
      },

      clearQueue: () => {
        set({ items: [], isFlushing: false });
      },
    }),
    {
      name: MARK_SAFE_QUEUE_STORAGE_KEY,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: state => ({
        items: state.items,
      }),
      onRehydrateStorage: () => () => {
        useMarkSafeQueueStore.setState({ hasHydrated: true });
      },
    },
  ),
);
