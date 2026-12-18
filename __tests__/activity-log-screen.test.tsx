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
    activityLog: [],
    sections: [],
    checkedInCount: 0,
    todayCount: 0,
    hasHydrated: true,
    storageError: null,
    refreshing: false,
    handleRefresh: jest.fn(),
    filter: 'ALL',
    setFilter: jest.fn(),
    checkInCount: 0,
    checkOutCount: 0,
    isClearSheetVisible: false,
    openClearSheet: jest.fn(),
    closeClearSheet: jest.fn(),
    confirmClear: jest.fn(),
    selectedEntry: null,
    selectEntry: jest.fn(),
    closeEntry: jest.fn(),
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

  test('shows an empty state when there are no activity entries', async () => {
    const tree = await renderScreen();
    expect(getText(tree)).toContain('No Attendance History Yet');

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
    const closeEntry = jest.fn();
    jest.mocked(useActivityLog).mockReturnValue(
      createActivityLogState({
        activityLog: [entry],
        sections: [{ title: 'Today', data: [entry] }],
        selectedEntry: entry,
        closeEntry,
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
    expect(closeEntry).toHaveBeenCalledTimes(1);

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
