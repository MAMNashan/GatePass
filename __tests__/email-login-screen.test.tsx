import React from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { AppApiError } from '../src/api/api-error';
import { requestOtp } from '../src/api/services/auth-service';
import { RequestOtpResponse } from '../src/types/auth';
import { EmailLoginScreen } from '../src/screens/email-login-screen';

jest.mock('../src/api/services/auth-service', () => ({
  requestOtp: jest.fn(),
  verifyOtp: jest.fn(),
}));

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

jest.mock('../src/hooks/use-staggered-entrance', () => ({
  useStaggeredEntrance: (count: number) =>
    Array.from({ length: count }, () => ({})),
}));

jest.mock('../src/hooks/use-shake-animation', () => ({
  useShakeAnimation: () => ({ shakeStyle: {}, shake: jest.fn() }),
}));

jest.mock('../src/components/bottom-sheet', () => {
  const ReactLib = require('react');
  const { Text, View } = require('react-native');

  return {
    BottomSheet: ({
      visible,
      title,
      children,
      testID,
    }: {
      visible: boolean;
      title?: string;
      children: React.ReactNode;
      testID?: string;
    }) =>
      visible
        ? ReactLib.createElement(
            View,
            { testID },
            title
              ? ReactLib.createElement(
                  Text,
                  { accessibilityRole: 'header' },
                  title,
                )
              : null,
            children,
          )
        : null,
  };
});

const mockRequestOtp = jest.mocked(requestOtp);

describe('EmailLoginScreen', () => {
  beforeEach(() => {
    mockRequestOtp.mockReset();
    mockRequestOtp.mockResolvedValue({
      requestId: 'request-1',
      expiresIn: 300,
    });
  });

  test.each([
    ['empty', ''],
    ['malformed', 'not-an-email'],
  ])('shows validation feedback for %s email', async (_label, email) => {
    const onOtpRequested = jest.fn();
    await render(
      <EmailLoginScreen initialEmail={email} onOtpRequested={onOtpRequested} />,
    );

    await fireEvent.press(
      screen.getByRole('button', { name: 'Send verification code' }),
    );

    expect(
      await screen.findByRole('header', { name: 'Check your email address' }),
    ).toBeTruthy();
    expect(screen.getByRole('alert').props.children).toBe(
      'Enter a valid email address.',
    );
    expect(screen.getByText(/name@company\.com/u)).toBeTruthy();
    expect(mockRequestOtp).not.toHaveBeenCalled();
    expect(onOtpRequested).not.toHaveBeenCalled();
  });

  test('clears inline and sheet validation feedback when the email changes', async () => {
    await render(
      <EmailLoginScreen initialEmail="" onOtpRequested={jest.fn()} />,
    );

    await fireEvent.press(
      screen.getByRole('button', { name: 'Send verification code' }),
    );
    expect(
      await screen.findByRole('header', { name: 'Check your email address' }),
    ).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Edit email' }));
    expect(
      screen.queryByRole('header', { name: 'Check your email address' }),
    ).toBeNull();
    expect(screen.getByRole('alert')).toBeTruthy();

    await fireEvent.changeText(
      screen.getByLabelText('Work email'),
      'alex@example.com',
    );
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('requests an OTP with normalized email and calls the continuation', async () => {
    const onOtpRequested = jest.fn();
    await render(
      <EmailLoginScreen
        initialEmail="  Alex@Example.com "
        onOtpRequested={onOtpRequested}
      />,
    );

    await act(async () => {
      fireEvent.press(
        screen.getByRole('button', { name: 'Send verification code' }),
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(mockRequestOtp).toHaveBeenCalledWith({
        email: 'alex@example.com',
      });
      expect(onOtpRequested).toHaveBeenCalledWith('alex@example.com');
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('disables the CTA while the OTP request is pending', async () => {
    let resolveRequest: ((response: RequestOtpResponse) => void) | undefined;
    mockRequestOtp.mockReturnValue(
      new Promise(resolve => {
        resolveRequest = resolve;
      }),
    );
    const onOtpRequested = jest.fn();
    await render(
      <EmailLoginScreen
        initialEmail="alex@example.com"
        onOtpRequested={onOtpRequested}
      />,
    );

    const continueButton = screen.getByRole('button', {
      name: 'Send verification code',
    });
    fireEvent.press(continueButton);

    await waitFor(() => {
      expect(continueButton.props.accessibilityState).toEqual({
        disabled: true,
        busy: true,
      });
    });
    expect(onOtpRequested).not.toHaveBeenCalled();

    await act(async () => {
      resolveRequest?.({ requestId: 'request-1', expiresIn: 300 });
    });
    await waitFor(() => {
      expect(continueButton.props.accessibilityState).toEqual({
        disabled: false,
        busy: false,
      });
      expect(onOtpRequested).toHaveBeenCalledWith('alex@example.com');
    });
  });

  test('shows a service error in the inline field and error sheet', async () => {
    const rateLimitError: AppApiError = {
      code: 'rate_limit_exceeded',
      message: 'Too many attempts. Please wait before trying again.',
      status: 429,
      isRetryable: true,
    };
    mockRequestOtp.mockRejectedValue(rateLimitError);
    await render(
      <EmailLoginScreen
        initialEmail="alex@example.com"
        onOtpRequested={jest.fn()}
      />,
    );

    await act(async () => {
      fireEvent.press(
        screen.getByRole('button', { name: 'Send verification code' }),
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(
      await screen.findByRole('header', { name: 'Too many attempts' }),
    ).toBeTruthy();
    expect(screen.getByRole('alert').props.children).toBe(
      rateLimitError.message,
    );
    expect(screen.getAllByText(rateLimitError.message)).toHaveLength(2);
  });

  test('opens and dismisses sign-in help', async () => {
    await render(
      <EmailLoginScreen initialEmail="" onOtpRequested={jest.fn()} />,
    );

    await fireEvent.press(
      screen.getByRole('button', { name: 'Need help signing in' }),
    );
    expect(
      await screen.findByText(/contact your site administrator/u),
    ).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Got it' }));
    await waitFor(() => {
      expect(screen.queryByText(/contact your site administrator/u)).toBeNull();
    });
  });
});
