import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { EmailOtpScreen } from '../src/screens/email-otp-screen';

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

async function renderScreen(onChangeEmail = jest.fn()) {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      <EmailOtpScreen email="alex@example.com" onChangeEmail={onChangeEmail} />,
    );
  });
  return tree;
}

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
    await button.props.onPress();
  });
}

async function typeCode(
  tree: ReactTestRenderer.ReactTestRenderer,
  value: string,
) {
  const input = tree.root.findByProps({
    accessibilityLabel: '6-digit email verification code',
  });
  await ReactTestRenderer.act(async () => {
    input.props.onChangeText(value);
  });
}

async function unmount(tree: ReactTestRenderer.ReactTestRenderer) {
  await ReactTestRenderer.act(async () => {
    tree.unmount();
  });
}

describe('EmailOtpScreen', () => {
  test('shows the masked email and lets the user change it', async () => {
    const onChangeEmail = jest.fn();
    const tree = await renderScreen(onChangeEmail);

    expect(getText(tree)).toContain('Check your inbox');
    expect(getText(tree)).toContain('al•••@example.com');

    await press(tree, 'Change email');
    expect(onChangeEmail).toHaveBeenCalledTimes(1);
    await unmount(tree);
  });

  test('shows an error sheet for an incomplete code and keeps the inline error', async () => {
    const tree = await renderScreen();
    await typeCode(tree, '123');
    await press(tree, 'Verify and continue');

    expect(getText(tree)).toContain('Code incomplete');

    await press(tree, 'Re-enter code');
    const text = getText(tree);
    expect(text).not.toContain('Code incomplete');
    expect(text).toContain('Enter the complete 6-digit code.');

    // Typing again clears the error state.
    await typeCode(tree, '1234');
    expect(getText(tree)).not.toContain('Enter the complete 6-digit code.');
    await unmount(tree);
  });

  test('shows an incorrect-code sheet when the server rejects the code', async () => {
    const tree = await renderScreen();
    await typeCode(tree, '000000');
    await press(tree, 'Verify and continue');

    expect(getText(tree)).toContain('Incorrect code');
    expect(getText(tree)).toContain('The email code is invalid.');
    await unmount(tree);
  });

  test('disables resend while the countdown is running', async () => {
    const tree = await renderScreen();
    const [resend] = tree.root.findAllByProps({
      accessibilityLabel: 'Resend code in 01:00',
    });

    expect(resend.props.accessibilityState).toEqual({
      disabled: true,
      busy: false,
    });
    await unmount(tree);
  });
});
