import React from 'react';
import { Buffer } from 'buffer';
import mqtt, { MqttClient } from 'mqtt';
import { Text } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import {
  flushPendingAttendance,
  listenForOwnAttendance,
  parseAttendancePayload,
  resetAttendanceSyncForTests,
  shareAttendanceEntry,
} from '../src/api/services/attendance-sync-service';
import {
  listenForSiteOccupancy,
  parseSiteOccupancy,
  resetSiteOccupancyForTests,
  shareSiteOccupancy,
} from '../src/api/services/site-occupancy-service';
import {
  connectMQTT,
  resetMqttServiceForTests,
} from '../src/api/services/mqtt-service';
import { getAttendanceTopic, MQTT_TOPICS } from '../src/constants/config';
import {
  checkInOutHistoryRepository,
  clearProfileCacheForTests,
  resetDatabaseForTests,
  seedDatabase,
} from '../src/db';
import { ActivityLogScreen } from '../src/screens/activity-log-screen';
import { useAuthStore } from '../src/store/use-auth-store';
import {
  flushGateDatabaseWrites,
  useGateStore,
} from '../src/store/use-gate-store';
import { ActivityLogEntry, AttendanceAction } from '../src/types/gatepass';
import { createQrPassPayload } from '../src/utils/qr-validator';

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => undefined),
    removeItem: jest.fn(async () => undefined),
  },
}));

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

jest.mock('mqtt', () => ({
  __esModule: true,
  default: { connect: jest.fn() },
}));

type Listener = (...args: unknown[]) => void;
type Callback = (err?: Error | null) => void;

/** Broker connection that delivers whatever `emit('message')` is given. */
function createClient() {
  const listeners = new Map<string, Listener[]>();
  return {
    connected: true,
    on: jest.fn((event: string, listener: Listener) => {
      listeners.set(event, [...(listeners.get(event) ?? []), listener]);
    }),
    subscribe: jest.fn((_topic: string, _options: object, done?: Callback) =>
      done?.(null),
    ),
    publish: jest.fn(
      (_topic: string, _body: string, _options: object, done?: Callback) =>
        done?.(null),
    ),
    reconnect: jest.fn(),
    removeAllListeners: jest.fn(),
    end: jest.fn(),
    emit: (event: string, ...args: unknown[]) =>
      listeners.get(event)?.forEach(listener => listener(...args)),
  };
}

const START = Date.now();

function scan(
  id: string,
  action: AttendanceAction,
  timestamp: number,
  workerId = 'W004',
): ActivityLogEntry {
  return {
    id,
    workerId,
    workerName: 'Priya Nair',
    siteId: 'SITE-1',
    action,
    timestamp,
    result: 'ALLOWED',
  };
}

let client: ReturnType<typeof createClient>;
const onStatusChange = jest.fn();

async function connect() {
  await connectMQTT({ onStatusChange, onEvacuationMessage: jest.fn() });
  client.emit('connect');
}

function attendanceMessages() {
  return client.publish.mock.calls.filter(([topic]) =>
    topic.startsWith(MQTT_TOPICS.attendancePrefix),
  );
}

beforeEach(async () => {
  resetMqttServiceForTests();
  resetAttendanceSyncForTests();
  resetSiteOccupancyForTests();
  onStatusChange.mockClear();
  client = createClient();
  jest.mocked(mqtt.connect).mockReturnValue(client as unknown as MqttClient);
  clearProfileCacheForTests();
  await flushGateDatabaseWrites();
  await resetDatabaseForTests();
  await seedDatabase();
  useGateStore.setState({
    activityLog: [],
    attendanceByWorker: {},
    usedPasses: {},
    hasHydrated: true,
    storageError: null,
  });
});

afterEach(async () => {
  await flushGateDatabaseWrites();
  resetMqttServiceForTests();
});

describe('sending accepted scans', () => {
  test('publishes to the scanned worker topic without the name', async () => {
    await connect();
    await shareAttendanceEntry(scan('a', 'CHECK_IN', START));

    const [[topic, body, options]] = attendanceMessages();
    expect(topic).toBe(getAttendanceTopic('W004'));
    expect(options).toEqual({ qos: 1, retain: false });
    expect(JSON.parse(body)).toEqual({
      id: 'a',
      workerId: 'W004',
      siteId: 'SITE-1',
      action: 'CHECK_IN',
      timestamp: START,
    });
  });

  test('holds scans made while disconnected and sends each one once', async () => {
    await shareAttendanceEntry(scan('a', 'CHECK_IN', START));
    await shareAttendanceEntry(scan('b', 'CHECK_OUT', START + 1));
    await connect();
    expect(attendanceMessages()).toHaveLength(0);

    await flushPendingAttendance();
    await flushPendingAttendance();
    expect(attendanceMessages().map(([, body]) => JSON.parse(body).id)).toEqual(
      ['a', 'b'],
    );
  });

  test('never builds a topic from an unsafe scanned ID', async () => {
    await connect();
    for (const workerId of ['#', '+', 'W001/x', '']) {
      await shareAttendanceEntry(scan('a', 'CHECK_IN', START, workerId));
    }
    expect(attendanceMessages()).toHaveLength(0);
  });
});

describe('receiving scans', () => {
  test('subscribes only to the own topic, again on every reconnect', async () => {
    const stop = listenForOwnAttendance('W004');
    client.subscribe.mockImplementation((topic, _options, done) =>
      done?.(
        topic === getAttendanceTopic('W004') ? new Error('refused') : null,
      ),
    );
    await connect();
    client.emit('connect');

    const topics = client.subscribe.mock.calls
      .map(([topic]) => topic)
      .filter(topic => topic.startsWith(MQTT_TOPICS.attendancePrefix));
    expect(topics).toEqual([
      getAttendanceTopic('W004'),
      getAttendanceTopic('W004'),
    ]);
    // A refused attendance topic must not look like a broken alarm link.
    expect(onStatusChange).not.toHaveBeenCalledWith('error', expect.anything());
    stop();
  });

  test('rejects malformed scans and scans of another worker', () => {
    const valid = scan('a', 'CHECK_IN', START);
    expect(parseAttendancePayload({ ...valid }, 'W004', START)).toMatchObject({
      id: 'a',
      workerName: 'Priya Nair',
    });
    for (const change of [
      { workerId: 'W001' },
      { id: '' },
      { siteId: 5 },
      { action: 'TELEPORT' },
      { timestamp: 'now' },
      { timestamp: START + 60 * 60_000 },
    ]) {
      expect(
        parseAttendancePayload({ ...valid, ...change }, 'W004', START),
      ).toBeNull();
    }
  });

  test('orders late arrivals by scan time and ignores repeats', async () => {
    const { receiveAttendanceEntries } = useGateStore.getState();
    receiveAttendanceEntries([scan('out', 'CHECK_OUT', START)]);
    receiveAttendanceEntries([scan('in', 'CHECK_IN', START - 1_000)]);
    receiveAttendanceEntries([scan('out', 'CHECK_OUT', START)]);

    const { activityLog, attendanceByWorker } = useGateStore.getState();
    expect(activityLog.map(entry => entry.id)).toEqual(['out', 'in']);
    expect(attendanceByWorker.W004).toBe('CHECKED_OUT');

    await flushGateDatabaseWrites();
    const saved = await checkInOutHistoryRepository.listByWorker('W004');
    expect(saved.slice(0, 2).map(entry => entry.id)).toEqual(['out', 'in']);
  });
});

test('worker Activity follows check-in and check-out without a refresh', async () => {
  useAuthStore.setState({
    user: {
      id: 'user-priya-nair',
      email: 'priya.nair@example.com',
      name: 'Priya Nair',
      role: 'worker',
    },
    role: 'worker',
  });
  const stop = listenForOwnAttendance('W004');
  await connect();

  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(<ActivityLogScreen />);
  });
  const text = () =>
    tree.root
      .findAllByType(Text)
      .map(node => node.props.children)
      .flat(Infinity)
      .join(' ');
  const deliver = (entry: ActivityLogEntry, topicWorkerId = 'W004') =>
    ReactTestRenderer.act(async () => {
      client.emit(
        'message',
        getAttendanceTopic(topicWorkerId),
        Buffer.from(JSON.stringify(entry)),
        {},
      );
    });

  expect(text()).toContain('Not arrived');
  expect(text()).toContain('— On site now — Today 0 All events');

  await deliver(scan('in', 'CHECK_IN', START));
  expect(text()).toContain('Still on site');
  expect(text()).toContain('1 All events');
  expect(text()).toContain('Checked in');

  await deliver(scan('out', 'CHECK_OUT', START + 1_000));
  expect(text()).not.toContain('Still on site');
  expect(text()).toContain('2 All events');
  expect(text()).toContain('Checked out');

  // Another worker's scan is dropped, whichever topic it arrives on.
  await deliver(scan('x', 'CHECK_IN', START, 'W001'));
  await deliver(scan('y', 'CHECK_IN', START, 'W001'), 'W001');
  expect(text()).not.toContain('W001');
  expect(useGateStore.getState().attendanceByWorker).not.toHaveProperty('W001');

  await ReactTestRenderer.act(async () => {
    tree.unmount();
  });
  stop();
});

describe('site totals', () => {
  const totals = () =>
    client.publish.mock.calls.filter(
      ([topic]) => topic === MQTT_TOPICS.occupancy,
    );
  const latestTotals = () => JSON.parse(totals()[totals().length - 1][1]);
  const scanPass = (workerId: string, now: number) =>
    useGateStore
      .getState()
      .recordAccessScan(createQrPassPayload(workerId, 'SITE-1', now), now);

  test('worker cards follow every scan and match the manager', async () => {
    await connect();
    const stopSharing = shareSiteOccupancy();
    const stopListening = listenForSiteOccupancy();
    // The manager's scans happen on "another phone": record what it sends.
    scanPass('W001', START);
    const first = totals()[0][1];
    scanPass('W002', START + 1);
    const second = totals()[1][1];
    scanPass('W001', START + 2);
    const third = totals()[2][1];
    stopSharing();
    expect(totals()).toHaveLength(3);
    expect(totals()[0][2]).toEqual({ qos: 1, retain: true });

    const signIn = (role: 'manager' | 'worker', email: string) =>
      useAuthStore.setState({
        user: { id: email, email, name: 'Someone', role },
        role,
      });
    const cards = (tree: ReactTestRenderer.ReactTestRenderer) =>
      ['On site now', 'Today', 'All events'].map(label => {
        const [tile] = tree.root.findAll(node =>
          String(node.props.accessibilityLabel).startsWith(`${label}, `),
        );
        return tile.props;
      });
    let tree!: ReactTestRenderer.ReactTestRenderer;
    const render = () =>
      ReactTestRenderer.act(async () => {
        tree = ReactTestRenderer.create(<ActivityLogScreen />);
      });
    const unmount = () =>
      ReactTestRenderer.act(async () => {
        tree.unmount();
      });

    signIn('manager', 'site.manager@example.com');
    await render();
    const managerLabels = cards(tree)
      .slice(0, 2)
      .map(card => card.accessibilityLabel);
    expect(managerLabels).toEqual(['On site now, 1', 'Today, 2']);
    await unmount();

    // A worker phone: no site log, only what the broker delivers.
    resetSiteOccupancyForTests();
    useGateStore.setState({ activityLog: [], attendanceByWorker: {} });
    signIn('worker', 'priya.nair@example.com');
    await render();
    const seen: string[][] = [];
    for (const body of [first, second, third, first]) {
      await ReactTestRenderer.act(async () => {
        client.emit('message', MQTT_TOPICS.occupancy, Buffer.from(body), {});
      });
      seen.push(cards(tree).map(card => card.accessibilityLabel));
    }
    expect(seen).toEqual([
      ['On site now, 1', 'Today, 1', 'All events, 0'],
      ['On site now, 2', 'Today, 2', 'All events, 0'],
      [...managerLabels, 'All events, 0'],
      // A repeated old message changes nothing.
      [...managerLabels, 'All events, 0'],
    ]);
    for (const card of cards(tree)) {
      expect(card.onPress).toBeUndefined();
      expect(card.accessibilityRole).toBeUndefined();
    }
    await unmount();
    stopListening();
  });

  test('sends numbers only', async () => {
    await connect();
    const stop = shareSiteOccupancy();
    scanPass('W001', START);
    stop();
    expect(latestTotals()).toEqual({
      onSite: 1,
      checkedInToday: 1,
      asOf: START,
      countedAt: expect.any(Number),
    });
    expect(
      parseSiteOccupancy({ ...latestTotals(), workerIds: ['W001'] } as object),
    ).not.toHaveProperty('workerIds');
  });

  test('a phone without scans never resets the site totals', async () => {
    await connect();
    await useGateStore.getState().hydrateFromDatabase();
    // Only the sample history is saved here.
    expect(useGateStore.getState().activityLog.length).toBeGreaterThan(0);
    shareSiteOccupancy()();
    expect(totals()).toHaveLength(0);
  });

  test('shares current totals after a reconnect and after clearing', async () => {
    scanPass('W001', START);
    await connect();
    const stop = shareSiteOccupancy();
    expect(latestTotals()).toMatchObject({ onSite: 1, checkedInToday: 1 });

    useGateStore.getState().clearHistory();
    stop();
    expect(latestTotals()).toMatchObject({ onSite: 0, checkedInToday: 0 });
  });

  test('rejects malformed totals', () => {
    const valid = { onSite: 1, checkedInToday: 1, asOf: 5, countedAt: 5 };
    expect(parseSiteOccupancy(valid, 10)).toEqual(valid);
    for (const change of [
      { onSite: -1 },
      { onSite: 1.5 },
      { checkedInToday: '1' },
      { asOf: 6 },
      { countedAt: 60 * 60_000 },
    ]) {
      expect(parseSiteOccupancy({ ...valid, ...change }, 10)).toBeNull();
    }
  });
});

describe('loading saved history', () => {
  test('keeps a scan made while the database is being read', async () => {
    const listRecent = checkInOutHistoryRepository.listRecent.bind(
      checkInOutHistoryRepository,
    );
    const spy = jest
      .spyOn(checkInOutHistoryRepository, 'listRecent')
      .mockImplementationOnce(async limit => {
        const stale = await listRecent(limit);
        useGateStore
          .getState()
          .recordAccessScan(createQrPassPayload('W004', 'SITE-1'));
        return stale;
      });

    await useGateStore.getState().hydrateFromDatabase('priya.nair@example.com');
    expect(useGateStore.getState().activityLog[0]).toMatchObject({
      workerId: 'W004',
      action: 'CHECK_IN',
    });
    expect(useGateStore.getState().attendanceByWorker.W004).toBe('CHECKED_IN');
    spy.mockRestore();
  });

  test('startup loading does not undo a sign-in that finished first', async () => {
    const { currentWorker } = useGateStore.getState();
    useGateStore.setState({
      currentWorker: { ...currentWorker, workerId: 'W001' },
    });
    const startup = useGateStore.getState().hydrateFromDatabase();
    useGateStore.setState({
      currentWorker: { ...currentWorker, workerId: 'W004' },
    });
    await startup;
    expect(useGateStore.getState().currentWorker.workerId).toBe('W004');
  });
});
