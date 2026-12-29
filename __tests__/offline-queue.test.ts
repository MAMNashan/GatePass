import type * as QueueService from '../src/api/services/mark-safe-queue-service';
import type * as MqttService from '../src/api/services/mqtt-service';
import type * as QueueStore from '../src/store/use-mark-safe-queue-store';
import { MQTT_TOPICS } from '../src/constants/config';
import { MarkSafeQueueItem } from '../src/types/gatepass';

/** What is saved on the phone. Survives `startApp`, like a real restart. */
const mockStorage = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (key: string) => mockStorage.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => {
      mockStorage.set(key, value);
    }),
    removeItem: jest.fn(async (key: string) => {
      mockStorage.delete(key);
    }),
  },
}));

const mockConnect = jest.fn();
jest.mock('mqtt', () => ({
  __esModule: true,
  default: { connect: () => mockConnect() },
}));

const START = 1_798_700_000_000;
const STORAGE_KEY = 'gatepass-mark-safe-queue';

interface App {
  service: typeof QueueService;
  mqtt: typeof MqttService;
  useQueue: typeof QueueStore.useMarkSafeQueueStore;
  item: (alarmId: string) => MarkSafeQueueItem | undefined;
  /** Queues a report for W001 as if the phone had no signal. */
  queueOffline: (alarmId: string, timestamp?: number) => Promise<unknown>;
}

/** A cold start: new memory, same storage. */
async function startApp(): Promise<App> {
  let service!: typeof QueueService;
  let mqtt!: typeof MqttService;
  let store!: typeof QueueStore;
  jest.isolateModules(() => {
    store = require('../src/store/use-mark-safe-queue-store');
    mqtt = require('../src/api/services/mqtt-service');
    service = require('../src/api/services/mark-safe-queue-service');
  });
  const useQueue = store.useMarkSafeQueueStore;
  await useQueue.persist.rehydrate();
  return {
    service,
    mqtt,
    useQueue,
    item: alarmId =>
      useQueue.getState().getItemByAlarmAndWorker(alarmId, 'W001'),
    queueOffline: (alarmId, timestamp = START) =>
      service.submitMarkSafeConfirmation({
        alarmId,
        workerId: 'W001',
        timestamp,
        isOnline: false,
      }),
  };
}

function savedItems(): MarkSafeQueueItem[] {
  const saved = mockStorage.get(STORAGE_KEY);
  return saved ? JSON.parse(saved).state.items : [];
}

/** Accepts every report except those for the given alarms. */
function createPublisher(errors: Record<string, string> = {}) {
  return jest.fn<
    ReturnType<QueueService.MarkSafePublisher>,
    Parameters<QueueService.MarkSafePublisher>
  >(async (workerId, time = 0, metadata) => {
    const error = errors[metadata?.alarmId ?? ''];
    if (error) {
      throw new Error(error);
    }
    return { workerId, time };
  });
}

function sentAlarms(publisher: ReturnType<typeof createPublisher>) {
  return publisher.mock.calls.map(([, , metadata]) => metadata?.alarmId);
}

let app: App;

beforeEach(async () => {
  jest.useFakeTimers({ now: START });
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  mockStorage.clear();
  app = await startApp();
});

afterEach(() => {
  app.mqtt.resetMqttServiceForTests();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe('order and duplicates', () => {
  test('sends the oldest report first, whatever order they were queued in', async () => {
    await app.queueOffline('SECOND', START + 2_000);
    await app.queueOffline('THIRD', START + 3_000);
    await app.queueOffline('FIRST', START + 1_000);

    const publisher = createPublisher();
    await app.service.flushPendingMarkSafeQueue(publisher);
    expect(sentAlarms(publisher)).toEqual(['FIRST', 'SECOND', 'THIRD']);
    // The time the worker was safe, not the time it was sent.
    expect(publisher.mock.calls[0][1]).toBe(START + 1_000);
  });

  test('a report that cannot be sent does not hold up later ones', async () => {
    await app.queueOffline('REFUSED', START);
    await app.queueOffline('DROPPED', START + 1);
    await app.queueOffline('GOOD', START + 2);
    const publisher = createPublisher({
      REFUSED: 'ACL denied',
      DROPPED: 'Network connection lost',
    });

    await expect(
      app.service.flushPendingMarkSafeQueue(publisher),
    ).resolves.toEqual({ attempted: 3, sent: 1, pending: 1, failed: 1 });
    expect(app.item('REFUSED')?.status).toBe('failed');
    expect(app.item('DROPPED')?.status).toBe('pending');
    expect(app.item('GOOD')?.status).toBe('sent');
  });

  test('queueing the same alarm and worker again changes nothing', async () => {
    const { enqueue, markSent } = app.useQueue.getState();
    const first = enqueue({ alarmId: 'A', workerId: 'W001', timestamp: START });
    const repeat = enqueue({
      alarmId: ' A ',
      workerId: ' W001 ',
      timestamp: START + 5_000,
    });
    expect(first.deduplicated).toBe(false);
    expect(repeat).toEqual({ item: first.item, deduplicated: true });

    markSent(first.item.id, START + 6_000);
    expect(enqueue({ alarmId: 'A', workerId: 'W001' }).item.status).toBe(
      'sent',
    );
    expect(app.useQueue.getState().items).toHaveLength(1);

    // Another worker in the same alarm is a separate report.
    enqueue({ alarmId: 'A', workerId: 'W002' });
    expect(app.useQueue.getState().items).toHaveLength(2);
  });

  test('a full queue drops sent reports, never waiting ones', async () => {
    const { enqueue, markSent } = app.useQueue.getState();
    enqueue({ alarmId: 'WAITING', workerId: 'W001' });
    for (let index = 0; index < 100; index += 1) {
      const { item } = enqueue({ alarmId: `SENT-${index}`, workerId: 'W001' });
      markSent(item.id);
    }
    expect(app.useQueue.getState().items).toHaveLength(100);
    expect(app.item('WAITING')?.status).toBe('pending');
    expect(app.item('SENT-0')).toBeUndefined();
    expect(app.item('SENT-99')).toBeDefined();
  });
});

describe('restart', () => {
  test('a report cut off by a crash is sent again after the restart', async () => {
    const neverAnswers = jest.fn(() => new Promise<never>(() => undefined));
    app.service
      .submitMarkSafeConfirmation({
        alarmId: 'CRASH',
        workerId: 'W001',
        timestamp: START,
        publisher: neverAnswers,
      })
      .catch(() => undefined);
    const publisher = createPublisher();
    // While it is being sent, a flush leaves it alone.
    await app.service.flushPendingMarkSafeQueue(publisher);
    expect(neverAnswers).toHaveBeenCalledTimes(1);
    expect(publisher).not.toHaveBeenCalled();
    expect(savedItems()).toMatchObject([{ status: 'pending', attempts: 0 }]);

    app = await startApp();
    expect(app.useQueue.getState()).toMatchObject({
      hasHydrated: true,
      isFlushing: false,
    });
    await app.service.flushPendingMarkSafeQueue(publisher);
    expect(sentAlarms(publisher)).toEqual(['CRASH']);
    expect(publisher.mock.calls[0][1]).toBe(START);
  });

  test('restores every report with its status, attempts and error', async () => {
    await app.queueOffline('REFUSED', START);
    await app.queueOffline('DROPPED', START + 1);
    await app.queueOffline('GOOD', START + 2);
    await app.service.flushPendingMarkSafeQueue(
      createPublisher({ REFUSED: 'ACL denied', DROPPED: 'offline' }),
    );
    const before = app.useQueue.getState().items;

    app = await startApp();
    expect(app.useQueue.getState().items).toEqual(before);
    // Only the waiting one is sent without the worker asking.
    const publisher = createPublisher();
    await app.service.flushPendingMarkSafeQueue(publisher);
    expect(sentAlarms(publisher)).toEqual(['DROPPED']);
  });

  test('still works when the saved queue is damaged', async () => {
    mockStorage.set(STORAGE_KEY, '{not json');
    app = await startApp();
    expect(app.useQueue.getState()).toMatchObject({
      items: [],
      hasHydrated: true,
    });
    await app.queueOffline('NEW');
    expect(savedItems()).toHaveLength(1);
  });
});

describe('failures', () => {
  test('stops retrying by itself after the last allowed attempt', async () => {
    const { MAX_AUTO_FLUSH_ATTEMPTS, flushPendingMarkSafeQueue } = app.service;
    await app.queueOffline('A');
    // Having no signal is not an attempt.
    await app.queueOffline('A');
    expect(app.item('A')).toMatchObject({ attempts: 0, lastAttemptAt: null });

    const publisher = createPublisher({ A: 'Network timeout' });
    for (let attempt = 1; attempt <= MAX_AUTO_FLUSH_ATTEMPTS; attempt += 1) {
      jest.setSystemTime(START + attempt * 1_000);
      await flushPendingMarkSafeQueue(publisher);
      expect(app.item('A')).toMatchObject({
        status: attempt < MAX_AUTO_FLUSH_ATTEMPTS ? 'pending' : 'failed',
        attempts: attempt,
        lastAttemptAt: START + attempt * 1_000,
      });
    }
    await expect(flushPendingMarkSafeQueue(publisher)).resolves.toMatchObject({
      attempted: 0,
    });
    expect(publisher).toHaveBeenCalledTimes(MAX_AUTO_FLUSH_ATTEMPTS);
    expect(savedItems()).toMatchObject([
      { status: 'failed', lastError: 'Network timeout' },
    ]);
  });

  test('a manual retry gives a failed report a full set of attempts', async () => {
    const { flushPendingMarkSafeQueue, retryMarkSafeQueueItem } = app.service;
    await app.queueOffline('A');
    await flushPendingMarkSafeQueue(createPublisher({ A: 'ACL denied' }));
    expect(app.item('A')).toMatchObject({ status: 'failed', attempts: 1 });

    const offline = createPublisher({ A: 'offline' });
    await retryMarkSafeQueueItem('A:W001', { publisher: offline });
    expect(app.item('A')).toMatchObject({ status: 'pending', attempts: 0 });

    const publisher = createPublisher();
    await flushPendingMarkSafeQueue(publisher);
    expect(sentAlarms(publisher)).toEqual(['A']);
    await expect(
      retryMarkSafeQueueItem('UNKNOWN:W001', { publisher }),
    ).resolves.toBeNull();
  });

  test('waits for the reconnect backoff, then sends each report once', async () => {
    const listeners = new Map<string, (...args: unknown[]) => void>();
    const client = {
      connected: false,
      on: jest.fn((event: string, listener: () => void) =>
        listeners.set(event, listener),
      ),
      subscribe: jest.fn(),
      publish: jest.fn(
        (
          _topic: string,
          _body: string,
          _options: object,
          done?: (error: null) => void,
        ) => done?.(null),
      ),
      reconnect: jest.fn(),
      removeAllListeners: jest.fn(),
      end: jest.fn(),
    };
    mockConnect.mockReturnValue(client);
    jest.spyOn(Math, 'random').mockReturnValue(0.5);
    const reports = () =>
      client.publish.mock.calls.filter(([topic]) => topic === MQTT_TOPICS.safe);

    // Flushes on every connect, as App does.
    const flushes: Array<Promise<unknown>> = [];
    await app.mqtt.connectMQTT({
      onStatusChange: status => {
        if (status === 'connected') {
          flushes.push(app.service.flushPendingMarkSafeQueue());
        }
      },
      onEvacuationMessage: jest.fn(),
    });
    await app.service.submitMarkSafeConfirmation({
      alarmId: 'A',
      workerId: 'W001',
      timestamp: START,
    });
    expect(app.item('A')?.status).toBe('pending');

    // 1 s, then 2 s, then 4 s.
    let expected = 0;
    for (const delay of [1_000, 2_000, 4_000]) {
      listeners.get('close')?.();
      jest.advanceTimersByTime(delay - 1);
      expect(client.reconnect).toHaveBeenCalledTimes(expected);
      jest.advanceTimersByTime(1);
      expected += 1;
      expect(client.reconnect).toHaveBeenCalledTimes(expected);
    }
    expect(reports()).toHaveLength(0);
    expect(app.item('A')).toMatchObject({ status: 'pending', attempts: 0 });

    client.connected = true;
    listeners.get('connect')?.();
    listeners.get('connect')?.();
    await Promise.all(flushes);
    expect(reports()).toHaveLength(1);
    expect(app.item('A')?.status).toBe('sent');
  });
});

describe('acknowledgement', () => {
  test('is saved at once and keeps the report so it is never sent twice', async () => {
    await app.queueOffline('A');
    jest.setSystemTime(START + 9_000);
    await app.service.flushPendingMarkSafeQueue(createPublisher());
    expect(savedItems()).toMatchObject([
      {
        id: 'A:W001',
        status: 'sent',
        attempts: 1,
        sentAt: START + 9_000,
        lastError: null,
      },
    ]);

    app = await startApp();
    const publisher = createPublisher();
    await app.service.flushPendingMarkSafeQueue(publisher);
    await expect(
      app.service.submitMarkSafeConfirmation({
        alarmId: 'A',
        workerId: 'W001',
        publisher,
      }),
    ).resolves.toMatchObject({ status: 'sent', deduplicated: true });
    await app.service.retryMarkSafeQueueItem('A:W001', { publisher });
    expect(publisher).not.toHaveBeenCalled();
  });

  test('touches only the named report, and clearing empties storage', async () => {
    await app.queueOffline('A');
    await app.queueOffline('B');
    app.useQueue.getState().markSent('A:W001');
    app.useQueue.getState().markSent('UNKNOWN:W001');
    expect(
      savedItems().map(({ alarmId, status }) => `${alarmId} ${status}`),
    ).toEqual(['B pending', 'A sent']);

    app.useQueue.getState().clearQueue();
    expect(savedItems()).toEqual([]);
    app = await startApp();
    expect(app.useQueue.getState().items).toEqual([]);
  });
});
