import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { WorkerPassScreen } from '../src/screens/worker-pass-screen';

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

jest.mock('react-native-qrcode-svg', () => {
  const ReactLib = require('react');
  const { View } = require('react-native');
  return (props: Record<string, unknown>) =>
    ReactLib.createElement(View, { testID: 'qr-code', ...props });
});

function getText(tree: ReactTestRenderer.ReactTestRenderer): string {
  return tree.root
    .findAllByType(Text)
    .map(node => node.props.children)
    .flat(Infinity)
    .join(' ');
}

async function press(
  tree: ReactTestRenderer.ReactTestRenderer,
  accessibilityLabel: string,
) {
  const [button] = tree.root.findAllByProps({ accessibilityLabel });
  await ReactTestRenderer.act(async () => {
    button.props.onPress();
  });
}

describe('WorkerPassScreen', () => {
  test('shows a clean worker name and ID, hides manager evacuation controls for workers, and enlarges the QR on tap', async () => {
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(<WorkerPassScreen isManager={false} />);
    });

    expect(getText(tree)).toContain('Alex Perera');
    expect(getText(tree)).not.toContain('(Sample)');
    expect(getText(tree)).toContain('W001');
    expect(getText(tree)).not.toContain('Trigger Evacuation');
    expect(
      tree.root.findByProps({ testID: 'mock-profile-avatar' }).props
        .accessibilityLabel,
    ).toBe('Profile photo of Alex Perera');
    expect(
      tree.root.findAllByProps({
        accessibilityLabel: 'Enlarged worker access QR code',
      }),
    ).toHaveLength(0);

    await press(tree, 'Worker access QR code');
    expect(
      tree.root.findAllByProps({
        accessibilityLabel: 'Enlarged worker access QR code',
      }).length,
    ).toBeGreaterThan(0);

    await press(tree, 'Done');
    expect(
      tree.root.findAllByProps({
        accessibilityLabel: 'Enlarged worker access QR code',
      }),
    ).toHaveLength(0);

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });

  test('shows Trigger Evacuation for managers and calls onTriggerEvacuation when pressed', async () => {
    const onTriggerEvacuation = jest.fn();
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <WorkerPassScreen
          isManager
          onTriggerEvacuation={onTriggerEvacuation}
        />,
      );
    });

    expect(getText(tree)).toContain('Trigger Evacuation');
    await press(tree, 'Trigger Evacuation');
    expect(onTriggerEvacuation).toHaveBeenCalledTimes(1);

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });
});
