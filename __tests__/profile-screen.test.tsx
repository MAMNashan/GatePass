import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { ProfileViewModel, useProfile } from '../src/hooks/use-profile';
import { ProfileScreen } from '../src/screens/profile-screen';
import { useAlarmStore } from '../src/store/use-alarm-store';

jest.mock('../src/hooks/use-profile', () => ({
  useProfile: jest.fn(),
}));

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => undefined),
    removeItem: jest.fn(async () => undefined),
  },
}));

jest.mock('mqtt', () => ({
  __esModule: true,
  default: {
    connect: jest.fn(),
  },
}));

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

function createProfileState(
  overrides: Partial<ProfileViewModel> = {},
): ProfileViewModel {
  return {
    initials: 'AP',
    name: 'Alex Perera',
    email: 'alex@example.com',
    accountId: 'user-alex',
    workerId: 'W001',
    role: 'Field Engineer',
    accessRole: 'worker',
    department: 'Site Operations',
    siteId: 'SITE-1',
    sessionLabel: 'Signed in',
    sessionTone: 'success',
    isLogoutSheetOpen: false,
    isLoggingOut: false,
    openLogoutSheet: jest.fn(),
    closeLogoutSheet: jest.fn(),
    confirmLogout: jest.fn(async () => undefined),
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
    tree = ReactTestRenderer.create(<ProfileScreen />);
  });
  return tree;
}

async function press(
  tree: ReactTestRenderer.ReactTestRenderer,
  accessibilityLabel: string,
) {
  const button = tree.root.findByProps({ accessibilityLabel });
  await ReactTestRenderer.act(async () => {
    await button.props.onPress();
  });
}

describe('ProfileScreen', () => {
  test('shows user, work and session details', async () => {
    jest.mocked(useProfile).mockReturnValue(createProfileState());

    const tree = await renderScreen();
    const text = getText(tree);
    expect(text).toContain('Alex Perera');
    expect(text).toContain('alex@example.com');
    expect(text).toContain('W001');
    expect(text).toContain('Field Engineer');
    expect(text).toContain('Worker');
    expect(text).toContain('Signed in');
    expect(text).not.toContain('Log out of GatePass?');
    expect(
      tree.root.findByProps({ testID: 'mock-profile-avatar' }).props
        .accessibilityLabel,
    ).toBe('Profile photo of Alex Perera');

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });

  test('opens the logout confirmation from the Log out button', async () => {
    const openLogoutSheet = jest.fn();
    jest
      .mocked(useProfile)
      .mockReturnValue(createProfileState({ openLogoutSheet }));

    const tree = await renderScreen();
    await press(tree, 'Log out');
    expect(openLogoutSheet).toHaveBeenCalledTimes(1);

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });

  test('confirms or cancels logout from the confirmation sheet', async () => {
    const confirmLogout = jest.fn(async () => undefined);
    const closeLogoutSheet = jest.fn();
    jest.mocked(useProfile).mockReturnValue(
      createProfileState({
        isLogoutSheetOpen: true,
        confirmLogout,
        closeLogoutSheet,
      }),
    );

    const tree = await renderScreen();
    expect(getText(tree)).toContain('Log out of GatePass?');

    await press(tree, 'Cancel');
    expect(closeLogoutSheet).toHaveBeenCalledTimes(1);

    await press(tree, 'Confirm log out');
    expect(confirmLogout).toHaveBeenCalledTimes(1);

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });

  test('fires new, duplicate, out-of-order, and clear actions from the __DEV__ Developer Menu', async () => {
    useAlarmStore.getState().resetAlarms();
    jest.mocked(useProfile).mockReturnValue(createProfileState());

    const tree = await renderScreen();

    // Open the Developer Menu sheet.
    await press(tree, 'Evacuation dev tools');
    expect(getText(tree)).toContain('New Test Alarm');
    expect(getText(tree)).toContain('Duplicate Alarm');
    expect(getText(tree)).toContain('Out-of-Order Alarm');
    expect(getText(tree)).toContain('Clear / Reset Alarm State');

    // 1. New Test Alarm activates a fresh alarm via receiveAlarm().
    await press(tree, 'New Test Alarm');
    const firstAlarmId = useAlarmStore.getState().activeAlarm?.alarmId;
    expect(firstAlarmId).toMatch(/^DEV-ALARM-1-/u);
    expect(useAlarmStore.getState().lastGuardDecision?.reason).toBe('accepted');

    // Re-open sheet to test Duplicate, Out-of-Order, and Clear.
    await press(tree, 'Evacuation dev tools');

    // 2. Duplicate Alarm is ignored with ignored_duplicate.
    await press(tree, 'Duplicate Alarm');
    expect(useAlarmStore.getState().activeAlarm?.alarmId).toBe(firstAlarmId);
    expect(useAlarmStore.getState().alarmQueue).toEqual([]);
    expect(useAlarmStore.getState().lastGuardDecision?.reason).toBe(
      'ignored_duplicate',
    );
    expect(getText(tree)).toContain('ignored_duplicate');

    // 3. Out-of-Order Alarm is ignored with ignored_out_of_order.
    await press(tree, 'Out-of-Order Alarm');
    expect(useAlarmStore.getState().activeAlarm?.alarmId).toBe(firstAlarmId);
    expect(useAlarmStore.getState().alarmQueue).toEqual([]);
    expect(useAlarmStore.getState().lastGuardDecision?.reason).toBe(
      'ignored_out_of_order',
    );
    expect(getText(tree)).toContain('ignored_out_of_order');

    // 4. Clear / Reset Alarm State resets alarm state cleanly.
    await press(tree, 'Clear / Reset Alarm State');
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
    expect(useAlarmStore.getState().activeAlarm).toBeNull();
    expect(useAlarmStore.getState().seenAlarmIds).toEqual([]);

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });

  test('hides Developer tools when __DEV__ is false', async () => {
    const globalWithDev = globalThis as unknown as { __DEV__: boolean };
    const originalDev = globalWithDev.__DEV__;
    globalWithDev.__DEV__ = false;

    try {
      jest.mocked(useProfile).mockReturnValue(createProfileState());
      const tree = await renderScreen();
      const text = getText(tree);
      expect(text).not.toContain('Developer tools');
      expect(text).not.toContain('Evacuation dev tools');

      await ReactTestRenderer.act(async () => {
        tree.unmount();
      });
    } finally {
      globalWithDev.__DEV__ = originalDev;
    }
  });
});
