import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { ActivityLogScreen } from '../src/screens/activity-log-screen';
import { useActivityLog } from '../src/hooks/use-activity-log';

jest.mock('../src/hooks/use-activity-log', () => ({
  useActivityLog: jest.fn(),
}));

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
    handleConfirmClear: jest.fn(),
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
});
