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

  test('opens 4-digit passcode confirmation before calling onTriggerEvacuation', async () => {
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

    // Sheet opens instead of triggering immediately.
    expect(onTriggerEvacuation).not.toHaveBeenCalled();
    expect(getText(tree)).toContain('Confirm Evacuation');

    // Incorrect passcode is rejected.
    const passcodeInput = tree.root.findByProps({
      accessibilityLabel: '4-digit evacuation passcode',
    });
    await ReactTestRenderer.act(async () => {
      passcodeInput.props.onChangeText('9999');
    });
    await press(tree, 'Confirm Evacuation');
    expect(onTriggerEvacuation).not.toHaveBeenCalled();
    expect(getText(tree)).toContain('Incorrect passcode');

    // Cancelling closes the sheet without triggering.
    await press(tree, 'Cancel');
    expect(onTriggerEvacuation).not.toHaveBeenCalled();
    expect(
      tree.root.findAllByProps({
        accessibilityLabel: '4-digit evacuation passcode',
      }),
    ).toHaveLength(0);

    // Reopen and enter valid passcode '1234' -> triggers evacuation.
    await press(tree, 'Trigger Evacuation');
    const reopenedInput = tree.root.findByProps({
      accessibilityLabel: '4-digit evacuation passcode',
    });
    await ReactTestRenderer.act(async () => {
      reopenedInput.props.onChangeText('1234');
    });
    await press(tree, 'Confirm Evacuation');
    expect(onTriggerEvacuation).toHaveBeenCalledTimes(1);

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });
});
