import React from 'react';
import { StyleSheet } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { RADIUS } from '../src/constants/theme';
import { BottomTabNavigator } from '../src/navigation/bottom-tab-navigator';
import type { UserRole } from '../src/types/auth';
import type { RootTab } from '../src/types/gatepass';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

async function renderNavigator(
  onSelectTab = jest.fn(),
  activeTab: RootTab = 'WorkerPass',
  role: UserRole = 'worker',
) {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      <BottomTabNavigator
        activeTab={activeTab}
        onSelectTab={onSelectTab}
        role={role}
      />,
    );
  });
  return tree;
}

/** Composite and host nodes share the same props, so de-duplicate labels. */
function getTabLabels(tree: ReactTestRenderer.ReactTestRenderer): string[] {
  const labels = tree.root
    .findAllByProps({ accessibilityRole: 'tab' })
    .map((tab): string => tab.props.accessibilityLabel);
  return [...new Set(labels)];
}

describe('BottomTabNavigator', () => {
  test('shows worker tabs without Scanner or hidden Alerts', async () => {
    const tree = await renderNavigator(jest.fn(), 'WorkerPass', 'worker');

    expect(getTabLabels(tree)).toEqual(['My Pass', 'Activity', 'Profile']);

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });

  test('shows Scanner for manager role while keeping Alerts hidden', async () => {
    const tree = await renderNavigator(jest.fn(), 'WorkerPass', 'manager');

    expect(getTabLabels(tree)).toEqual([
      'My Pass',
      'Scanner',
      'Activity',
      'Profile',
    ]);

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });

  test('selects the Profile tab when pressed', async () => {
    const onSelectTab = jest.fn();
    const tree = await renderNavigator(onSelectTab);
    const [profileTab] = tree.root.findAllByProps({
      accessibilityRole: 'tab',
      accessibilityLabel: 'Profile',
    });

    await ReactTestRenderer.act(async () => {
      profileTab.props.onPress();
    });
    expect(onSelectTab).toHaveBeenCalledWith('Profile');

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });

  test('shows the active route with selected semantics and a pill indicator', async () => {
    const tree = await renderNavigator(jest.fn(), 'Activity');
    const [activityTab] = tree.root.findAllByProps({
      accessibilityRole: 'tab',
      accessibilityLabel: 'Activity',
    });
    const [passTab] = tree.root.findAllByProps({
      accessibilityRole: 'tab',
      accessibilityLabel: 'My Pass',
    });
    const activeStyle = StyleSheet.flatten(activityTab.props.style);

    expect(activityTab.props.accessibilityState).toEqual({ selected: true });
    expect(activeStyle).toMatchObject({
      backgroundColor: 'rgba(29, 78, 216, 0.1)',
      borderRadius: RADIUS.full,
      borderWidth: 1,
    });
    expect(passTab.props.accessibilityState).toEqual({ selected: false });

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });
});
