import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { BottomTabNavigator } from '../src/navigation/bottom-tab-navigator';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

async function renderNavigator(onSelectTab = jest.fn()) {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      <BottomTabNavigator activeTab="WorkerPass" onSelectTab={onSelectTab} />,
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
  test('shows Profile in place of the hidden Alerts tab', async () => {
    const tree = await renderNavigator();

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
});
