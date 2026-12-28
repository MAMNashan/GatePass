import { useAlarmStore } from '../../store/use-alarm-store';
import {
  buildMarkSafeQueueKey,
  useMarkSafeQueueStore,
} from '../../store/use-mark-safe-queue-store';
import {
  MarkSafePayload,
  MarkSafeQueueItem,
  MarkSafeQueueItemStatus,
} from '../../types/gatepass';
import { MarkSafeMetadata, publishMarkSafe } from './mqtt-service';

export const MAX_AUTO_FLUSH_ATTEMPTS = 3;
export const OFFLINE_PENDING_MESSAGE =
  'Saved offline. Will send automatically once reconnected.';

export type MarkSafePublisher = (
  workerId: string,
  time?: number,
  metadata?: MarkSafeMetadata,
) => Promise<MarkSafePayload>;

export interface SubmitMarkSafeInput {
  alarmId: string;
  workerId: string;
  workerName?: string;
  timestamp?: number;
  /** Optional explicit connectivity hint; when `false`, enqueues offline immediately. */
  isOnline?: boolean;
  /** Optional publisher override for unit tests. */
  publisher?: MarkSafePublisher;
}

export interface SubmitMarkSafeResult {
  item: MarkSafeQueueItem;
  status: MarkSafeQueueItemStatus;
  deduplicated: boolean;
  error?: string;
}

export interface FlushMarkSafeQueueResult {
  attempted: number;
  sent: number;
  pending: number;
  failed: number;
}

let activeFlushPromise: Promise<FlushMarkSafeQueueResult> | null = null;
const inFlightDeliveries = new Map<string, Promise<MarkSafeQueueItem>>();

function isOfflineOrDisconnectedError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? error.message.toLowerCase()
      : String(error).toLowerCase();

  return (
    message.includes('not connected') ||
    message.includes('offline') ||
    message.includes('network') ||
    message.includes('disconnect') ||
    message.includes('connection') ||
    message.includes('timeout') ||
    message.includes('timed out')
  );
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  return fallback;
}

function syncConfirmedToAlarmStore(
  alarmId: string,
  workerId: string,
  confirmedTime: number,
): void {
  const alarmStore = useAlarmStore.getState();
  if (alarmStore.activeAlarm?.alarmId === alarmId) {
    alarmStore.setMarkSafeConfirmed(workerId, confirmedTime);
  }
}

async function deliverQueueItem(
  item: MarkSafeQueueItem,
  publisher: MarkSafePublisher,
  options: { isFlushAttempt: boolean; isOnline?: boolean },
): Promise<MarkSafeQueueItem> {
  const existingDelivery = inFlightDeliveries.get(item.id);
  if (existingDelivery) {
    return existingDelivery;
  }

  const queueStore = useMarkSafeQueueStore.getState();

  if (options.isOnline === false) {
    queueStore.markPending(item.id, {
      error: OFFLINE_PENDING_MESSAGE,
      incrementAttempts: false,
    });
    return (
      useMarkSafeQueueStore
        .getState()
        .items.find(entry => entry.id === item.id) ?? item
    );
  }

  const deliveryPromise = (async (): Promise<MarkSafeQueueItem> => {
    try {
      const confirmed = await publisher(item.workerId, item.timestamp, {
        alarmId: item.alarmId,
        ...(item.workerName ? { name: item.workerName } : {}),
        timestamp: item.timestamp,
      });
      const sentAt = Date.now();
      queueStore.markSent(item.id, sentAt);
      syncConfirmedToAlarmStore(
        item.alarmId,
        confirmed.workerId,
        confirmed.time,
      );

      if (__DEV__) {
        console.log(
          `[MarkSafeQueue] status=sent alarmId=${item.alarmId} workerId=${item.workerId}`,
        );
      }
    } catch (error) {
      const errorMessage = getErrorMessage(
        error,
        'Failed to publish safety confirmation.',
      );
      const offlineLike = isOfflineOrDisconnectedError(error);
      const nextAttempts = item.attempts + 1;

      // Keep item pending for automatic flush when offline/disconnected, unless
      // repeated reconnect flushes have exhausted auto-retry attempts.
      if (
        offlineLike &&
        (!options.isFlushAttempt || nextAttempts < MAX_AUTO_FLUSH_ATTEMPTS)
      ) {
        queueStore.markPending(item.id, {
          error: OFFLINE_PENDING_MESSAGE,
          attemptedAt: Date.now(),
          incrementAttempts: options.isFlushAttempt,
        });
        if (__DEV__) {
          console.log(
            `[MarkSafeQueue] status=pending alarmId=${item.alarmId} workerId=${item.workerId} reason=${errorMessage}`,
          );
        }
      } else {
        queueStore.markFailed(item.id, errorMessage, Date.now());
        const alarmStore = useAlarmStore.getState();
        if (alarmStore.activeAlarm?.alarmId === item.alarmId) {
          alarmStore.setMarkSafeFailed(errorMessage);
        }
        if (__DEV__) {
          console.warn(
            `[MarkSafeQueue] status=failed alarmId=${item.alarmId} workerId=${item.workerId} error=${errorMessage}`,
          );
        }
      }
    }

    return (
      useMarkSafeQueueStore
        .getState()
        .items.find(entry => entry.id === item.id) ?? item
    );
  })();

  inFlightDeliveries.set(item.id, deliveryPromise);
  try {
    return await deliveryPromise;
  } finally {
    if (inFlightDeliveries.get(item.id) === deliveryPromise) {
      inFlightDeliveries.delete(item.id);
    }
  }
}

/**
 * Submits a worker's Mark Safe confirmation with offline queue persistence and
 * `alarmId + workerId` deduplication:
 * - If already `sent`, suppresses duplicate publishing.
 * - If offline or broker disconnected, persists as `pending` for auto-flush.
 * - If publish succeeds, marks as `sent` and confirms in `useAlarmStore`.
 * - If a non-offline publish error occurs, persists as `failed` for manual retry.
 */
export async function submitMarkSafeConfirmation(
  input: SubmitMarkSafeInput,
): Promise<SubmitMarkSafeResult> {
  const publisher = input.publisher ?? publishMarkSafe;
  const timestamp = input.timestamp ?? Date.now();
  const queueStore = useMarkSafeQueueStore.getState();

  const { item, deduplicated } = queueStore.enqueue({
    alarmId: input.alarmId,
    workerId: input.workerId,
    workerName: input.workerName,
    timestamp,
    initialStatus: 'pending',
  });

  // Already delivered for this alarm + worker -> suppress duplicate publish.
  if (deduplicated && item.status === 'sent') {
    syncConfirmedToAlarmStore(item.alarmId, item.workerId, item.timestamp);
    return {
      item,
      status: 'sent',
      deduplicated: true,
    };
  }

  const alarmStore = useAlarmStore.getState();
  const isActiveAlarm = alarmStore.activeAlarm?.alarmId === item.alarmId;

  if (input.isOnline === false) {
    queueStore.markPending(item.id, {
      error: OFFLINE_PENDING_MESSAGE,
      incrementAttempts: false,
    });
    const updated =
      useMarkSafeQueueStore
        .getState()
        .items.find(entry => entry.id === item.id) ?? item;
    return {
      item: updated,
      status: updated.status,
      deduplicated,
      error: updated.lastError ?? undefined,
    };
  }

  if (isActiveAlarm) {
    alarmStore.setMarkSafePublishing();
  }

  const updated = await deliverQueueItem(item, publisher, {
    isFlushAttempt: false,
    isOnline: input.isOnline,
  });

  // If queued offline (pending), clear the transient `publishing` spinner on
  // `useAlarmStore` so the overlay displays the pending offline state cleanly.
  if (
    updated.status === 'pending' &&
    useAlarmStore.getState().activeAlarm?.alarmId === item.alarmId &&
    useAlarmStore.getState().markSafeStatus === 'publishing'
  ) {
    useAlarmStore.setState({ markSafeStatus: 'idle', markSafeError: null });
  }

  return {
    item: updated,
    status: updated.status,
    deduplicated,
    ...(updated.lastError ? { error: updated.lastError } : {}),
  };
}

/**
 * Automatically flushes all `pending` Mark Safe items in chronological order.
 * Safe to call concurrently from network and MQTT reconnect hooks.
 */
export function flushPendingMarkSafeQueue(
  publisher: MarkSafePublisher = publishMarkSafe,
): Promise<FlushMarkSafeQueueResult> {
  if (activeFlushPromise) {
    return activeFlushPromise;
  }

  const runFlush = (async (): Promise<FlushMarkSafeQueueResult> => {
    const queueStore = useMarkSafeQueueStore.getState();
    const pendingItems = [...queueStore.items]
      .filter(
        item => item.status === 'pending' && !inFlightDeliveries.has(item.id),
      )
      .sort((a, b) => a.timestamp - b.timestamp);

    if (pendingItems.length === 0) {
      return { attempted: 0, sent: 0, pending: 0, failed: 0 };
    }

    queueStore.setIsFlushing(true);
    let sent = 0;
    let pending = 0;
    let failed = 0;

    try {
      for (const item of pendingItems) {
        const updated = await deliverQueueItem(item, publisher, {
          isFlushAttempt: true,
        });
        if (updated.status === 'sent') {
          sent += 1;
        } else if (updated.status === 'failed') {
          failed += 1;
        } else {
          pending += 1;
        }
      }
    } finally {
      useMarkSafeQueueStore.getState().setIsFlushing(false);
    }

    return {
      attempted: pendingItems.length,
      sent,
      pending,
      failed,
    };
  })();

  const trackedFlush = runFlush.finally(() => {
    if (activeFlushPromise === trackedFlush) {
      activeFlushPromise = null;
    }
  });

  activeFlushPromise = trackedFlush;
  return trackedFlush;
}

/**
 * Manually retries a `failed` (or `pending`) queued Mark Safe item.
 */
export async function retryMarkSafeQueueItem(
  alarmIdOrKey: string,
  options?: {
    workerId?: string;
    isOnline?: boolean;
    publisher?: MarkSafePublisher;
  },
): Promise<SubmitMarkSafeResult | null> {
  const key = options?.workerId
    ? buildMarkSafeQueueKey(alarmIdOrKey, options.workerId)
    : alarmIdOrKey;

  const prepared = useMarkSafeQueueStore.getState().prepareRetry(key);
  if (!prepared) {
    return null;
  }
  if (prepared.status === 'sent') {
    return { item: prepared, status: 'sent', deduplicated: true };
  }

  const alarmStore = useAlarmStore.getState();
  if (alarmStore.activeAlarm?.alarmId === prepared.alarmId) {
    alarmStore.setMarkSafePublishing();
  }

  const publisher = options?.publisher ?? publishMarkSafe;
  const updated = await deliverQueueItem(prepared, publisher, {
    isFlushAttempt: false,
    isOnline: options?.isOnline,
  });

  if (
    updated.status === 'pending' &&
    useAlarmStore.getState().activeAlarm?.alarmId === prepared.alarmId &&
    useAlarmStore.getState().markSafeStatus === 'publishing'
  ) {
    useAlarmStore.setState({ markSafeStatus: 'idle', markSafeError: null });
  }

  return {
    item: updated,
    status: updated.status,
    deduplicated: false,
    ...(updated.lastError ? { error: updated.lastError } : {}),
  };
}
