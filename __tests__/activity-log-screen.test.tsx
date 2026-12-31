import React from 'react';
import { StyleSheet, Text } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { ActivityLogScreen } from '../src/screens/activity-log-screen';
import { useActivityLog } from '../src/hooks/use-activity-log';
import { ActivityLogEntry } from '../src/types/gatepass';

jest.mock('../src/hooks/use-activity-log', () => ({
  useActivityLog: jest.fn(),
}));

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

const entry: ActivityLogEntry = {
  id: 'W002-1',
  workerId: 'W002',
  workerName: 'Maya Silva (Sample)',
  siteId: 'SITE-1',
  action: 'CHECK_IN',
  timestamp: Date.now(),
  result: 'ALLOWED',
};

function createActivityLogState(
  overrides: Partial<ReturnType<typeof useActivityLog>> = {},
): ReturnType<typeof useActivityLog> {
  return {
    role: 'manager',
    currentWorkerId: 'M001',
    canClearHistory: true,
    activityLog: [],
    evacuationItems: [],
    sections: [],
    checkedInCount: 0,
    todayCount: 0,
    hasHydrated: true,
    storageError: null,
    refreshing: false,
    handleRefresh: jest.fn(),
    filter: 'ALL',
    setFilter: jest.fn(),
    siteFilter: 'ALL',
    setSiteFilter: jest.fn(),
    dateRangeFilter: 'ALL',
    setDateRangeFilter: jest.fn(),
    availableSites: [],
    hasActiveFilters: false,
    resetFilters: jest.fn(),
    pendingEntryIds: new Set<string>(),
    checkInCount: 0,
    checkOutCount: 0,
    isClearSheetVisible: false,
    openClearSheet: jest.fn(),
    closeClearSheet: jest.fn(),
    confirmClear: jest.fn(),
    selectedEntry: null,
    selectEntry: jest.fn(),
    closeDetails: jest.fn(),
    managerView: 'events',
    setManagerView: jest.fn(),
    openDrillDown: jest.fn(),
    searchQuery: '',
    setSearchQuery: jest.fn(),
    searchSuggestions: [],
    workerList: [],
    workerCounts: {
      all: 0,
      on_site: 0,
      checked_out: 0,
      not_arrived: 0,
      today: 0,
    },
    todayMovement: { arrivals: 0, departures: 0 },
    shiftSummary: null,
    selectedWorker: null,
    selectWorker: jest.fn(),
    ...overrides,
  };
}

function getText(tree: ReactTestRenderer.ReactTestRenderer): string {
  return tree.root
    .findAllByType(Text)
    .map(node => node.props.children)
    .flat(Infinity)
    .join(' ');
}

async function renderScreen() {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(<ActivityLogScreen />);
  });
  return tree;
}

describe('ActivityLogScreen states', () => {
  beforeEach(() => {
    jest.mocked(useActivityLog).mockReturnValue(createActivityLogState());
  });

  test('shows a loading state before saved activity has hydrated', async () => {
    jest
      .mocked(useActivityLog)
      .mockReturnValue(createActivityLogState({ hasHydrated: false }));

    const tree = await renderScreen();
    expect(getText(tree)).toContain('Loading saved attendance history...');

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });

  test('shows manager scanner guidance in empty state for managers', async () => {
    jest.mocked(useActivityLog).mockReturnValue(
      createActivityLogState({
        role: 'manager',
        canClearHistory: true,
      }),
    );

    const tree = await renderScreen();
    const text = getText(tree);
    expect(text).toContain('No Attendance History Yet');
    expect(text).toContain('Scan a valid pass in the Scanner tab');

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });

  test('shows worker-appropriate empty state text without scanner tab instruction for workers', async () => {
    jest.mocked(useActivityLog).mockReturnValue(
      createActivityLogState({
        role: 'worker',
        currentWorkerId: 'W004',
        canClearHistory: false,
      }),
    );

    const tree = await renderScreen();
    const text = getText(tree);
    expect(text).toContain('No Attendance History Yet');
    expect(text).toContain(
      'Your check-ins and check-outs will appear here once scanned by a manager.',
    );
    expect(text).not.toContain('Scan a valid pass in the Scanner tab');

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });

  test('hides global clear button for workers even when history exists', async () => {
    jest.mocked(useActivityLog).mockReturnValue(
      createActivityLogState({
        role: 'worker',
        currentWorkerId: 'W002',
        canClearHistory: false,
        activityLog: [entry],
        sections: [{ title: 'Today', data: [entry] }],
      }),
    );

    const tree = await renderScreen();
    const clearButtons = tree.root.findAllByProps({
      accessibilityLabel: 'Clear activity log',
    });
    expect(clearButtons).toHaveLength(0);

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });

  test('renders evacuation and evacuation QR history timestamps when present', async () => {
    const receivedAt = new Date(2026, 11, 23, 14, 15, 0).getTime();
    const consumedAt = new Date(2026, 11, 23, 14, 21, 0).getTime();
    const clearedAt = new Date(2026, 11, 23, 14, 30, 0).getTime();

    jest.mocked(useActivityLog).mockReturnValue(
      createActivityLogState({
        role: 'worker',
        currentWorkerId: 'W004',
        canClearHistory: false,
        activityLog: [entry],
        sections: [{ title: 'Today', data: [entry] }],
        evacuationItems: [
          {
            id: 'evac-1',
            alarmId: 'EVAC-DRILL-01',
            siteId: 'SITE-1',
            status: 'CLEARED',
            receivedAt,
            clearedAt,
            safeConfirmedAt: consumedAt,
            safeWorkerCount: 1,
            qrTokenCode: 'EVACQR-123456789ABC-W004',
            qrTokenStatus: 'consumed',
            qrTokenIssuedAt: receivedAt,
            qrTokenConsumedAt: consumedAt,
          },
        ],
      }),
    );

    const tree = await renderScreen();
    const text = getText(tree);
    expect(text).toContain('Evacuation & QR History');
    expect(text).toContain('EVAC-DRILL-01');
    expect(text).toContain('Triggered:');
    expect(text).toContain('Ended:');
    expect(text).toContain('Marked safe:');
    expect(text).toContain('EVACQR-123456789ABC-W004');
    expect(text).toContain('CONSUMED');

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });

  test('centers each activity summary card to use its full width', async () => {
    const tree = await renderScreen();

    for (const label of ['On site now', 'Today', 'All events']) {
      const labelNode = tree.root.findByProps({ children: label });
      const tileStyle = StyleSheet.flatten(labelNode.parent?.props.style);
      const labelStyle = StyleSheet.flatten(labelNode.props.style);

      expect(tileStyle.alignItems).toBe('center');
      expect(labelStyle.textAlign).toBe('center');
    }

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });

  test('shows a retry action when loading saved activity fails', async () => {
    const handleRefresh = jest.fn();
    jest.mocked(useActivityLog).mockReturnValue(
      createActivityLogState({
        storageError: 'Storage unavailable.',
        handleRefresh,
      }),
    );

    const tree = await renderScreen();
    expect(getText(tree)).toContain('Storage Error: Storage unavailable.');

    const retryButton = tree.root.findByProps({
      accessibilityLabel: 'Retry',
    });
    await ReactTestRenderer.act(async () => {
      retryButton.props.onPress();
    });
    expect(handleRefresh).toHaveBeenCalledTimes(1);

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });

  test('opens entry details when an activity row is pressed', async () => {
    const selectEntry = jest.fn();
    jest.mocked(useActivityLog).mockReturnValue(
      createActivityLogState({
        activityLog: [entry],
        sections: [{ title: 'Today', data: [entry] }],
        selectEntry,
      }),
    );

    const tree = await renderScreen();
    const row = tree.root.findByProps({
      accessibilityLabel: 'View Maya Silva details',
    });
    await ReactTestRenderer.act(async () => {
      row.props.onPress();
    });
    expect(selectEntry).toHaveBeenCalledWith(entry);

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });

  test('shows the detail sheet for the selected entry and closes it', async () => {
    const closeDetails = jest.fn();
    jest.mocked(useActivityLog).mockReturnValue(
      createActivityLogState({
        activityLog: [entry],
        sections: [{ title: 'Today', data: [entry] }],
        selectedEntry: entry,
        closeDetails,
      }),
    );

    const tree = await renderScreen();
    const text = getText(tree);
    expect(text).toContain('Worker ID');
    expect(text).toContain('Pass verified at the gate');

    const doneButton = tree.root.findByProps({ accessibilityLabel: 'Done' });
    await ReactTestRenderer.act(async () => {
      doneButton.props.onPress();
    });
    expect(closeDetails).toHaveBeenCalledTimes(1);

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });

  test('filters the log from the segmented control', async () => {
    const setFilter = jest.fn();
    jest.mocked(useActivityLog).mockReturnValue(
      createActivityLogState({
        activityLog: [entry],
        sections: [{ title: 'Today', data: [entry] }],
        checkInCount: 1,
        setFilter,
      }),
    );

    const tree = await renderScreen();
    const [checkOuts] = tree.root.findAllByProps({
      accessibilityLabel: 'Check-outs, 0',
    });
    await ReactTestRenderer.act(async () => {
      checkOuts.props.onPress();
    });
    expect(setFilter).toHaveBeenCalledWith('CHECK_OUT');

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });

  test('confirms clearing the log from the glass confirmation sheet', async () => {
    const openClearSheet = jest.fn();
    const confirmClear = jest.fn();
    jest.mocked(useActivityLog).mockReturnValue(
      createActivityLogState({
        activityLog: [entry],
        sections: [{ title: 'Today', data: [entry] }],
        isClearSheetVisible: true,
        openClearSheet,
        confirmClear,
      }),
    );

    const tree = await renderScreen();
    const [trash] = tree.root.findAllByProps({
      accessibilityLabel: 'Clear activity log',
    });
    await ReactTestRenderer.act(async () => {
      trash.props.onPress();
    });
    expect(openClearSheet).toHaveBeenCalledTimes(1);
    expect(getText(tree)).toContain('Clear activity log?');

    const [confirm] = tree.root.findAllByProps({
      accessibilityLabel: 'Confirm clear activity log',
    });
    await ReactTestRenderer.act(async () => {
      confirm.props.onPress();
    });
    expect(confirmClear).toHaveBeenCalledTimes(1);

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });
});
