import type * as AttendanceSync from '../src/api/services/attendance-sync-service';
import type * as ManagerSync from '../src/api/services/manager-sync-service';
import type * as MqttService from '../src/api/services/mqtt-service';
import type * as Occupancy from '../src/api/services/site-occupancy-service';
import type * as Db from '../src/db';
import type * as GateStore from '../src/store/use-gate-store';
import type * as OccupancyStore from '../src/store/use-site-occupancy-store';
import { MQTT_TOPICS } from '../src/constants/config';
import {
  countOccupancy,
  summarizeAttendance,
} from '../src/utils/attendance-summary';
import { createQrPassPayload } from '../src/utils/qr-validator';

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => undefined),
    removeItem: jest.fn(async () => undefined),
  },
}));

type Listener = (...args: unknown[]) => void;
type Callback = (err?: Error | null) => void;

interface FakeClient {
  connected: boolean;
  topics: Set<string>;
  /** QoS 1 messages kept for a `clean: false` session while offline. */
  queued: Array<[string, string]>;
  emit: (event: string, ...args: unknown[]) => void;
}

/** In-memory broker with retained messages and persistent sessions. */
const mockBroker = {
  clients: [] as FakeClient[],
  retained: new Map<string, string>(),
  log: [] as Array<{ topic: string; body: string }>,

  deliver(client: FakeClient, topic: string, body: string) {
    setTimeout(() => client.emit('message', topic, Buffer.from(body), {}), 1);
  },
  connect() {
    const listeners = new Map<string, Listener[]>();
    const client = {
      connected: false,
      topics: new Set<string>(),
      queued: [] as Array<[string, string]>,
      on(event: string, listener: Listener) {
        listeners.set(event, [...(listeners.get(event) ?? []), listener]);
      },
      emit(event: string, ...args: unknown[]) {
        listeners.get(event)?.forEach(listener => listener(...args));
      },
      subscribe(topic: string, _options: object, done?: Callback) {
        client.topics.add(topic);
        const retained = mockBroker.retained.get(topic);
        if (retained !== undefined) {
          mockBroker.deliver(client, topic, retained);
        }
        done?.(null);
      },
      publish(
        topic: string,
        body: string,
        options: { retain?: boolean },
        done?: Callback,
      ) {
        mockBroker.log.push({ topic, body });
        if (options.retain) {
          mockBroker.retained.set(topic, body);
        }
        for (const other of mockBroker.clients) {
          if (!other.topics.has(topic)) {
            continue;
          }
          if (other.connected) {
            mockBroker.deliver(other, topic, body);
          } else {
            other.queued.push([topic, body]);
          }
        }
        done?.(null);
      },
      reconnect() {},
      removeAllListeners() {},
      end() {},
    };
    mockBroker.clients.push(client);
    return client;
  },
};

jest.mock('mqtt', () => ({
  __esModule: true,
  default: { connect: () => mockBroker.connect() },
}));

/** One phone: its own copy of every store, service and database. */
class Phone {
  gate!: typeof GateStore;
  occupancy!: typeof OccupancyStore;
  private attendance!: typeof AttendanceSync;
  private manager!: typeof ManagerSync;
  private totals!: typeof Occupancy;
  private mqtt!: typeof MqttService;
  private db!: typeof Db;
  private client!: FakeClient;
  private stops: Array<() => void> = [];
  private stopSharing: (() => void) | null = null;

  constructor(private readonly role: 'manager' | 'worker') {
    jest.isolateModules(() => {
      this.db = require('../src/db');
      this.gate = require('../src/store/use-gate-store');
      this.occupancy = require('../src/store/use-site-occupancy-store');
      this.mqtt = require('../src/api/services/mqtt-service');
      this.attendance = require('../src/api/services/attendance-sync-service');
      this.totals = require('../src/api/services/site-occupancy-service');
      this.manager = require('../src/api/services/manager-sync-service');
    });
  }

  /** Mirrors the App effects for this role. */
  async signIn() {
    this.stops =
      this.role === 'manager'
        ? [this.manager.listenForSiteAttendance()]
        : [
            this.attendance.listenForOwnAttendance('W004'),
            this.totals.listenForSiteOccupancy(),
          ];
    await this.mqtt.connectMQTT({
      onStatusChange: () => undefined,
      onEvacuationMessage: () => undefined,
    });
    this.client = mockBroker.clients[mockBroker.clients.length - 1];
    this.goOnline();
  }

  goOnline() {
    this.client.connected = true;
    this.client.emit('connect');
    for (const [topic, body] of this.client.queued.splice(0)) {
      mockBroker.deliver(this.client, topic, body);
    }
    if (this.role === 'manager') {
      this.stopSharing = this.manager.shareSiteAttendance();
    }
    this.attendance.flushPendingAttendance().catch(() => undefined);
  }

  goOffline() {
    this.client.connected = false;
    this.stopSharing?.();
  }

  scan(workerId: string) {
    const now = Date.now();
    const entry = this.gate.useGateStore
      .getState()
      .recordAccessScan(createQrPassPayload(workerId, 'SITE-1', now), now);
    this.attendance.shareAttendanceEntry(entry).catch(() => undefined);
    return entry;
  }

  get log() {
    return this.gate.useGateStore.getState().activityLog;
  }

  /** What the manager Activity screen shows. */
  get view() {
    const { attendanceByWorker } = this.gate.useGateStore.getState();
    const workers = summarizeAttendance({
      entries: this.log,
      roster: [],
      attendanceByWorker,
      now: Date.now(),
    });
    return {
      ...countOccupancy(workers),
      allEvents: this.log.length,
      workers: workers.map(
        ({ workerName, currentStatus, checkInCount, checkOutCount }) =>
          `${workerName}: ${currentStatus} ${checkInCount}/${checkOutCount}`,
      ),
    };
  }

  async savedIds() {
    await this.gate.flushGateDatabaseWrites();
    const saved = await this.db.checkInOutHistoryRepository.listRecent();
    return saved.map(entry => entry.id);
  }

  dispose() {
    this.stopSharing?.();
    this.stops.forEach(stop => stop());
  }
}

let phones: Phone[] = [];

async function addPhone(role: 'manager' | 'worker' = 'manager') {
  const phone = new Phone(role);
  phones.push(phone);
  await phone.signIn();
  return phone;
}

/** Runs timers long enough for every message to settle. */
async function settle(ms = 5_000) {
  await jest.advanceTimersByTimeAsync(ms);
}

function retainedMessage(topic: string) {
  return JSON.parse(mockBroker.retained.get(topic) ?? 'null');
}

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 11, 23, 12, 0) });
  mockBroker.clients = [];
  mockBroker.retained.clear();
  mockBroker.log = [];
  phones = [];
});

afterEach(() => {
  phones.forEach(phone => phone.dispose());
  jest.useRealTimers();
});

test('two managers see the same live scans, counts and workers', async () => {
  const a = await addPhone();
  const b = await addPhone();
  await settle();

  a.scan('W001');
  await settle(10);
  expect(b.view).toMatchObject({ onSite: 1, checkedInToday: 1, allEvents: 1 });
  b.scan('W002');
  await settle(10);
  // Scanned in at A, out at B: B must know they were already on site.
  expect(b.scan('W001').action).toBe('CHECK_OUT');
  await settle();

  // Received scans survive a restart.
  expect(await b.savedIds()).toEqual(
    expect.arrayContaining(a.log.map(entry => entry.id)),
  );
  expect(a.view).toEqual(b.view);
  expect(a.view).toEqual({
    onSite: 1,
    checkedInToday: 2,
    allEvents: 3,
    workers: ['Alex Perera: checked_out 1/1', 'Maya Silva: on_site 1/0'],
  });
  expect(retainedMessage(MQTT_TOPICS.occupancy)).toMatchObject({
    onSite: 1,
    checkedInToday: 2,
  });
});

test('ignores repeats and places late scans by time', async () => {
  const a = await addPhone();
  await settle();
  const now = Date.now();
  const entry = (id: string, action: 'CHECK_IN' | 'CHECK_OUT', at: number) => ({
    id,
    workerId: 'W001',
    siteId: 'SITE-1',
    action,
    timestamp: at,
    result: 'ALLOWED' as const,
  });
  const { receiveAttendanceEntries } = a.gate.useGateStore.getState();
  const checkOut = entry('out', 'CHECK_OUT', now);
  receiveAttendanceEntries([checkOut, checkOut]);
  const { activityLog } = a.gate.useGateStore.getState();
  receiveAttendanceEntries([checkOut]);
  expect(a.gate.useGateStore.getState().activityLog).toBe(activityLog);

  // The older check-in must not put the worker back on site.
  receiveAttendanceEntries([entry('in', 'CHECK_IN', now - 60_000)]);
  expect(a.log.map(item => item.id)).toEqual(['out', 'in']);
  expect(a.view).toMatchObject({ onSite: 0, checkedInToday: 1 });
});

test('a manager who signs in late catches up before sharing totals', async () => {
  const a = await addPhone();
  await settle();
  ['W001', 'W002', 'W004'].forEach(id => a.scan(id));
  await settle();
  const ids = a.log.map(entry => entry.id);
  a.goOffline();
  mockBroker.log = [];

  // A is gone, so only the retained log can bring B up to date.
  const b = await addPhone();
  b.scan('W005');
  await settle();
  expect(b.view).toMatchObject({ onSite: 4, checkedInToday: 4, allEvents: 4 });
  expect(b.log.map(entry => entry.id)).toEqual(expect.arrayContaining(ids));

  // Workers never saw a total that missed A's scans.
  const sent = mockBroker.log
    .filter(({ topic }) => topic === MQTT_TOPICS.occupancy)
    .map(({ body }) => JSON.parse(body).onSite);
  expect(new Set(sent)).toEqual(new Set([4]));

  a.goOnline();
  await settle();
  expect(a.view).toEqual(b.view);
});

test('scans made on both phones while offline are merged', async () => {
  const a = await addPhone();
  const b = await addPhone();
  await settle();
  a.goOffline();
  b.goOffline();
  a.scan('W001');
  b.scan('W002');
  a.goOnline();
  await settle();
  b.goOnline();
  await settle();

  expect(a.view).toEqual(b.view);
  expect(a.view).toMatchObject({ onSite: 2, allEvents: 2 });
  expect(retainedMessage(MQTT_TOPICS.attendanceLog).entries).toHaveLength(2);

  // Settled means quiet: phones must not keep answering each other.
  mockBroker.log = [];
  await settle(60_000);
  expect(mockBroker.log).toEqual([]);
});

test('clearing one phone does not erase scans held by another', async () => {
  const a = await addPhone();
  const b = await addPhone();
  await settle();
  a.scan('W001');
  await settle();

  a.gate.useGateStore.getState().clearHistory();
  await settle();
  expect(b.view.allEvents).toBe(1);
  expect(a.view).toEqual(b.view);
  expect(retainedMessage(MQTT_TOPICS.occupancy)).toMatchObject({ onSite: 1 });

  // With no other phone holding scans, a clear reaches the broker too.
  b.dispose();
  b.goOffline();
  a.gate.useGateStore.getState().clearHistory();
  await settle();
  expect(retainedMessage(MQTT_TOPICS.attendanceLog)).toEqual({ entries: [] });
  expect(retainedMessage(MQTT_TOPICS.occupancy)).toMatchObject({ onSite: 0 });
});

test('worker phones receive totals but no other worker', async () => {
  const a = await addPhone();
  const worker = await addPhone('worker');
  await settle();
  a.scan('W001');
  a.scan('W004');
  await settle();

  const workerClient = mockBroker.clients[1];
  expect([...workerClient.topics].sort()).toEqual(
    [
      MQTT_TOPICS.evacuation,
      MQTT_TOPICS.occupancy,
      `${MQTT_TOPICS.attendancePrefix}/W004`,
    ].sort(),
  );
  expect(worker.log.map(entry => entry.workerId)).toEqual(['W004']);
  expect(
    worker.occupancy.useSiteOccupancyStore.getState().occupancy,
  ).toMatchObject({ onSite: 2, checkedInToday: 2 });
  // Names stay on the phones.
  expect(JSON.stringify(mockBroker.log)).not.toContain('Alex');
});

test('ignores malformed logs and drops invalid scans', async () => {
  const a = await addPhone();
  await settle();
  const good = {
    id: 'good',
    workerId: 'W001',
    siteId: 'SITE-1',
    action: 'CHECK_IN',
    timestamp: Date.now(),
  };
  const send = (body: unknown) =>
    mockBroker.deliver(
      mockBroker.clients[0],
      MQTT_TOPICS.attendanceLog,
      JSON.stringify(body),
    );
  send({ entries: 'nope' });
  send({ entries: [null, 5, { ...good, workerId: '#' }, good] });
  await settle();
  expect(a.log.map(entry => entry.id)).toEqual(['good']);
});
