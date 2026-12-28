import React from 'react';
import { Text, TextInput } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import {
  clearProfileCacheForTests,
  profileRepository,
  resetDatabaseForTests,
  seedDatabase,
} from '../src/db';
import { WorkerAvatar } from '../src/components/worker-avatar';
import { ActivityLogScreen } from '../src/screens/activity-log-screen';
import { useAuthStore } from '../src/store/use-auth-store';
import { useGateStore } from '../src/store/use-gate-store';
import { UserRole } from '../src/types/auth';
import { ActivityLogEntry, AttendanceAction } from '../src/types/gatepass';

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

const NOW = new Date(2026, 11, 23, 14, 0).getTime();
const at = (hour: number, day = 23) =>
  new Date(2026, 11, day, hour, 0).getTime();

function scan(
  workerId: string,
  workerName: string,
  action: AttendanceAction,
  timestamp: number,
): ActivityLogEntry {
  return {
    id: `${workerId}-${timestamp}`,
    workerId,
    workerName,
    siteId: 'SITE-1',
    action,
    timestamp,
    result: 'ALLOWED',
  };
}

// Alex: back on site after one trip. Maya: left. Priya: yesterday only.
const LOG: ActivityLogEntry[] = [
  scan('W001', 'Alex Perera', 'CHECK_IN', at(13)),
  scan('W001', 'Alex Perera', 'CHECK_OUT', at(12)),
  scan('W002', 'Maya Silva', 'CHECK_OUT', at(11)),
  scan('W002', 'Maya Silva', 'CHECK_IN', at(9)),
  scan('W001', 'Alex Perera', 'CHECK_IN', at(8)),
  scan('W004', 'Priya Nair', 'CHECK_OUT', at(17, 22)),
  scan('W004', 'Priya Nair', 'CHECK_IN', at(8, 22)),
];

type Tree = ReactTestRenderer.ReactTestRenderer;
let tree: Tree;

function getText(): string {
  return tree.root
    .findAllByType(Text)
    .map(node => node.props.children)
    .flat(Infinity)
    .join(' ');
}

function signIn(role: UserRole, email: string, name: string) {
  useAuthStore.setState({ user: { id: email, email, name, role }, role });
}

async function renderScreen() {
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(<ActivityLogScreen />);
  });
  // Lets the roster query finish.
  await ReactTestRenderer.act(async () => {
    await profileRepository.listByRole('worker');
  });
}

async function press(accessibilityLabel: string) {
  const [target] = tree.root.findAllByProps({ accessibilityLabel });
  expect(target).toBeDefined();
  await ReactTestRenderer.act(async () => {
    target.props.onPress();
  });
}

async function search(query: string) {
  await ReactTestRenderer.act(async () => {
    tree.root.findByType(TextInput).props.onChangeText(query);
  });
}

/** Names in the visible worker list. */
function listedWorkers(): string[] {
  const names = tree.root
    .findAll(node => /^View .+ attendance$/.test(node.props.accessibilityLabel))
    .map(node => String(node.props.accessibilityLabel).slice(5, -11));
  return [...new Set(names)];
}

beforeEach(async () => {
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
  clearProfileCacheForTests();
  await resetDatabaseForTests();
  await seedDatabase();
  useGateStore.setState({
    activityLog: LOG,
    attendanceByWorker: {
      W001: 'CHECKED_IN',
      W002: 'CHECKED_OUT',
      W004: 'CHECKED_OUT',
    },
    hasHydrated: true,
    storageError: null,
  });
});

afterEach(async () => {
  await ReactTestRenderer.act(async () => {
    tree.unmount();
  });
  jest.restoreAllMocks();
});

describe('manager activity view', () => {
  beforeEach(async () => {
    signIn('manager', 'site.manager@example.com', 'Nadia Fernando');
    await renderScreen();
  });

  test('summary cards open their own lists', async () => {
    expect(getText()).toContain('3 arrivals');
    expect(getText()).toContain('2 departures');
    expect(listedWorkers()).toEqual([]);

    await press('On site now, 1');
    expect(listedWorkers()).toEqual(['Alex Perera']);

    // Alex checked in twice but is counted once.
    await press('Today, 2');
    expect(listedWorkers()).toEqual(['Alex Perera', 'Maya Silva']);

    await press('All events, 7');
    expect(listedWorkers()).toEqual([]);
    expect(getText()).toContain('Yesterday');
  });

  test('filters by status, including rostered workers who have not arrived', async () => {
    await press('Checked out workers, 1');
    expect(listedWorkers()).toEqual(['Maya Silva']);

    await press('Not arrived today workers, 6');
    const absent = listedWorkers();
    expect(absent).toHaveLength(6);
    expect(absent).toContain('Priya Nair');
    expect(absent).not.toContain('Alex Perera');
    expect(absent).not.toContain('Nadia Fernando');

    await press('All workers, 8');
    expect(listedWorkers()).toHaveLength(8);
  });

  test('shows initials with a status ring for each worker', async () => {
    await press('All workers, 8');
    const avatars = (status: string) =>
      tree.root
        .findAll(
          node => node.type === WorkerAvatar && node.props.status === status,
        )
        .map(node => node.findByType(Text).props.children);

    expect(avatars('on_site')).toEqual(['AP']);
    expect(avatars('checked_out')).toEqual(['MS']);
    expect(avatars('not_arrived')).toHaveLength(6);

    // The sheet header repeats the avatar.
    await press('View Alex Perera attendance');
    expect(avatars('on_site')).toEqual(['AP', 'AP']);
  });

  test('searches by name, worker ID and site', async () => {
    await press('All workers, 8');
    await search('priya');
    expect(listedWorkers()).toEqual(['Priya Nair']);
    await search('w002');
    expect(listedWorkers()).toEqual(['Maya Silva']);
    await search('site-2');
    expect(listedWorkers()).toEqual(['Liam Fernando']);
    await search('nobody');
    expect(getText()).toContain('No matches');

    // A card opens its full list, not a leftover search.
    await press('Today, 2');
    expect(listedWorkers()).toHaveLength(2);
  });

  test('search also narrows the event feed', async () => {
    await search('maya');
    expect(getText()).toContain('Maya Silva');
    expect(getText()).not.toContain('Alex Perera');
  });

  test('worker row opens the attendance sheet', async () => {
    await press('On site now, 1');
    await press('View Alex Perera attendance');

    expect(
      tree.root.findAllByProps({ testID: 'worker-attendance-sheet' }).length,
    ).toBeGreaterThan(0);
    for (const label of [
      'Trips out: 1',
      'Total hours on site: 5h 00m',
      `First check-in: ${new Date(at(8)).toLocaleTimeString(undefined, {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })}`,
    ]) {
      expect(
        tree.root.findAllByProps({ accessibilityLabel: label }).length,
      ).toBeGreaterThan(0);
    }
    expect(getText()).toContain('Today’s timeline');
    expect(getText()).toContain('Still on site');

    await press('Done');
    expect(getText()).not.toContain('Today’s timeline');
  });

  test('event details lead to the same attendance sheet', async () => {
    await press('View Maya Silva details');
    expect(getText()).toContain('Pass verified at the gate');

    const [link] = tree.root.findAllByProps({
      title: 'View worker attendance',
    });
    await ReactTestRenderer.act(async () => {
      link.props.onPress();
    });
    expect(getText()).toContain('Today’s timeline');
    expect(getText()).not.toContain('Pass verified at the gate');

    await press('Done');
    expect(getText()).not.toContain('Pass verified at the gate');
  });
});

describe('worker activity view', () => {
  test('shows only the signed-in worker and never loads the roster', async () => {
    const listByRole = jest.spyOn(profileRepository, 'listByRole');
    signIn('worker', 'maya.silva@example.com', 'Maya Silva');
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(<ActivityLogScreen />);
    });

    expect(listByRole).not.toHaveBeenCalled();
    const text = getText();
    expect(text).toContain('Today’s shift');
    expect(text).toContain('2h 00m');
    for (const hidden of ['Alex Perera', 'W001', 'Priya Nair', 'arrivals']) {
      expect(text).not.toContain(hidden);
    }
    expect(tree.root.findAllByType(TextInput)).toHaveLength(0);
    // Alex is on site, but Maya's own tile must not count them.
    expect(
      tree.root.findAllByProps({ accessibilityLabel: 'On site now, 1' }),
    ).toHaveLength(0);

    await press('View Maya Silva details');
    expect(getText()).not.toContain('View worker attendance');
  });

  test('keeps the live total counting and earlier days visible', async () => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
    try {
      jest.spyOn(Date, 'now').mockReturnValue(NOW);
      useGateStore.setState({
        activityLog: [
          ...LOG,
          scan('W001', 'Alex Perera', 'CHECK_IN', at(8, 20)),
        ],
      });
      signIn('worker', 'alex@example.com', 'Alex Perera');
      await ReactTestRenderer.act(async () => {
        tree = ReactTestRenderer.create(<ActivityLogScreen />);
      });
      expect(getText()).toContain('5h 00m');
      expect(getText()).toContain('Dec 20, 2026');

      jest.spyOn(Date, 'now').mockReturnValue(NOW + 10 * 60_000);
      await ReactTestRenderer.act(async () => {
        jest.advanceTimersByTime(15_000);
      });
      expect(getText()).toContain('5h 10m');
    } finally {
      jest.useRealTimers();
    }
  });

  test('drops manager drill-down state if the role changes to worker', async () => {
    signIn('manager', 'site.manager@example.com', 'Nadia Fernando');
    await renderScreen();
    await press('On site now, 1');
    await press('View Alex Perera attendance');

    await ReactTestRenderer.act(async () => {
      signIn('worker', 'maya.silva@example.com', 'Maya Silva');
    });
    expect(getText()).not.toContain('Alex Perera');
    expect(getText()).toContain('Today’s shift');
  });
});
