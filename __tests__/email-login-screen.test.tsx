import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { EmailLoginScreen } from '../src/screens/email-login-screen';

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

async function render(element: React.ReactElement) {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(element);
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

test('shows an accessible validation error for an empty work email', async () => {
  const onOtpRequested = jest.fn();
  const tree = await render(
    <EmailLoginScreen initialEmail="" onOtpRequested={onOtpRequested} />,
  );
  const button = tree.root.findByProps({
    accessibilityLabel: 'Send verification code',
  });

  await ReactTestRenderer.act(async () => {
    await button.props.onPress();
  });

  expect(getText(tree)).toContain('Enter a valid email address.');
  expect(tree.root.findByProps({ accessibilityRole: 'alert' })).toBeTruthy();
  expect(onOtpRequested).not.toHaveBeenCalled();

  await ReactTestRenderer.act(async () => {
    tree.unmount();
  });
});

test('opens and dismisses sign-in help', async () => {
  const tree = await render(
    <EmailLoginScreen initialEmail="" onOtpRequested={jest.fn()} />,
  );
  const helpLink = tree.root.findByProps({
    accessibilityLabel: 'Need help signing in',
  });

  await ReactTestRenderer.act(async () => {
    helpLink.props.onPress();
  });

  expect(getText(tree)).toContain('contact your site administrator.');

  const dismissButton = tree.root.findByProps({ accessibilityLabel: 'Got it' });
  await ReactTestRenderer.act(async () => {
    dismissButton.props.onPress();
  });

  expect(getText(tree)).not.toContain('contact your site administrator.');
  await ReactTestRenderer.act(async () => {
    tree.unmount();
  });
});

test('shows an error bottom sheet for an invalid email and dismisses it', async () => {
  const tree = await render(
    <EmailLoginScreen initialEmail="not-an-email" onOtpRequested={jest.fn()} />,
  );
  const button = tree.root.findByProps({
    accessibilityLabel: 'Send verification code',
  });

  await ReactTestRenderer.act(async () => {
    await button.props.onPress();
  });

  expect(getText(tree)).toContain('Check your email address');
  expect(getText(tree)).toContain('name@company.com');

  const editButton = tree.root.findByProps({
    accessibilityLabel: 'Edit email',
  });
  await ReactTestRenderer.act(async () => {
    editButton.props.onPress();
  });

  const text = getText(tree);
  expect(text).not.toContain('Check your email address');
  // The inline error stays until the email is edited.
  expect(text).toContain('Enter a valid email address.');

  await ReactTestRenderer.act(async () => {
    tree.unmount();
  });
});
