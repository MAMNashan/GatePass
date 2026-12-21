import React from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { AppApiError } from '../src/api/api-error';
import { requestOtp, verifyOtp } from '../src/api/services/auth-service';
import { VerifyOtpResponse } from '../src/types/auth';
import { EmailOtpScreen } from '../src/screens/email-otp-screen';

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
const mockVerifyOtp = jest.mocked(verifyOtp);
const successfulVerification: VerifyOtpResponse = {
  user: {
    id: 'worker-1',
    email: 'alex@example.com',
    name: 'Alex Rivera',
    role: 'worker',
  },
  tokens: {
    accessToken: 'access-token',
    refreshToken: 'refresh-token',
    tokenType: 'Bearer',
    expiresIn: 3600,
  },
};

describe('EmailOtpScreen', () => {
  beforeEach(() => {
    mockRequestOtp.mockReset();
    mockVerifyOtp.mockReset();
    mockVerifyOtp.mockResolvedValue(successfulVerification);
  });

  test('renders the code input, masked email, change action, and resend countdown', async () => {
    const onChangeEmail = jest.fn();
    await render(
      <EmailOtpScreen email="alex@example.com" onChangeEmail={onChangeEmail} />,
    );

    expect(screen.getByText('Check your inbox')).toBeTruthy();
    expect(screen.getByText('al•••@example.com')).toBeTruthy();
    expect(
      screen.getByLabelText('6-digit email verification code'),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Verify and continue' }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Change email' })).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Resend code in 01:00' }).props
        .accessibilityState,
    ).toEqual({ disabled: true, busy: false });

    await fireEvent.press(screen.getByRole('button', { name: 'Change email' }));
    expect(onChangeEmail).toHaveBeenCalledTimes(1);
    expect(mockVerifyOtp).not.toHaveBeenCalled();
  });

  test.each(['', '123'])(
    'shows local validation for incomplete code "%s"',
    async code => {
      await render(
        <EmailOtpScreen email="alex@example.com" onChangeEmail={jest.fn()} />,
      );
      if (code.length > 0) {
        await fireEvent.changeText(
          screen.getByLabelText('6-digit email verification code'),
          code,
        );
      }

      await fireEvent.press(
        screen.getByRole('button', { name: 'Verify and continue' }),
      );

      expect(
        await screen.findByRole('header', { name: 'Code incomplete' }),
      ).toBeTruthy();
      expect(screen.getByRole('alert').props.children).toBe(
        'Enter the complete 6-digit code.',
      );
      expect(mockVerifyOtp).not.toHaveBeenCalled();

      await fireEvent.press(
        screen.getByRole('button', { name: 'Re-enter code' }),
      );
      expect(
        screen.queryByRole('header', { name: 'Code incomplete' }),
      ).toBeNull();
      expect(screen.getByRole('alert')).toBeTruthy();

      await fireEvent.changeText(
        screen.getByLabelText('6-digit email verification code'),
        '123456',
      );
      expect(screen.queryByRole('alert')).toBeNull();
    },
  );

  test('submits the email and six-digit code and clears the pending state on success', async () => {
    let resolveVerification:
      | ((response: VerifyOtpResponse) => void)
      | undefined;
    mockVerifyOtp.mockReturnValue(
      new Promise(resolve => {
        resolveVerification = resolve;
      }),
    );
    await render(
      <EmailOtpScreen email="alex@example.com" onChangeEmail={jest.fn()} />,
    );

    await fireEvent.changeText(
      screen.getByLabelText('6-digit email verification code'),
      '123456',
    );
    const verifyButton = screen.getByRole('button', {
      name: 'Verify and continue',
    });
    fireEvent.press(verifyButton);

    await waitFor(() => {
      expect(mockVerifyOtp).toHaveBeenCalledWith({
        email: 'alex@example.com',
        otp: '123456',
      });
      expect(verifyButton.props.accessibilityState).toEqual({
        disabled: true,
        busy: true,
      });
    });

    await act(async () => {
      resolveVerification?.(successfulVerification);
    });
    await waitFor(() => {
      expect(verifyButton.props.accessibilityState).toEqual({
        disabled: false,
        busy: false,
      });
    });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('header', { name: 'Incorrect code' })).toBeNull();
  });

  test('shows an error sheet and inline feedback when the service rejects a code', async () => {
    const invalidCodeError: AppApiError = {
      code: 'invalid_otp',
      message: 'The email code is invalid.',
      status: 401,
      isRetryable: false,
    };
    mockVerifyOtp.mockRejectedValue(invalidCodeError);
    await render(
      <EmailOtpScreen email="alex@example.com" onChangeEmail={jest.fn()} />,
    );

    await fireEvent.changeText(
      screen.getByLabelText('6-digit email verification code'),
      '000000',
    );
    await act(async () => {
      fireEvent.press(
        screen.getByRole('button', { name: 'Verify and continue' }),
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(
      await screen.findByRole('header', { name: 'Incorrect code' }),
    ).toBeTruthy();
    expect(screen.getByRole('alert').props.children).toBe(
      invalidCodeError.message,
    );
    expect(screen.getAllByText(/The email code is invalid/u)).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Re-enter code' })).toBeTruthy();
  });
});
