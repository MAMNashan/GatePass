import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { VisitorKioskScreen } from '../src/screens/visitor-kiosk-screen';
import { checkInVisitor } from '../src/services/visitor-service';
import { useVisitorStore } from '../src/store/use-visitor-store';

jest.mock('@react-native-async-storage/async-storage', () => {
  let store: Record<string, string> = {};
  return {
    __esModule: true,
    default: {
      getItem: jest.fn(async (key: string) => store[key] ?? null),
      setItem: jest.fn(async (key: string, value: string) => {
        store[key] = value;
      }),
      removeItem: jest.fn(async (key: string) => {
        delete store[key];
      }),
      clear: jest.fn(async () => {
        store = {};
      }),
    },
  };
});

const mockWindow = { width: 1024, height: 1366, scale: 2, fontScale: 1 };

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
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

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const press = async (name: string | RegExp) => fireEvent.press(button(name));
const choose = async (name: string | RegExp) =>
  fireEvent.press(screen.getByRole('radio', { name }));
const type = async (label: string, value: string) =>
  fireEvent.changeText(screen.getByLabelText(label), value);
const isDisabled = (name: string | RegExp) =>
  Boolean(button(name).props.accessibilityState?.disabled);

async function openPhoneStep(): Promise<void> {
  await press('New Visitor');
  await choose(/Visit as Individual/u);
  await press('Continue');
}

async function acceptTerms(
  confirmButtonLabel: string = 'Continue to Review',
): Promise<void> {
  expect(isDisabled(confirmButtonLabel)).toBe(true);
  await fireEvent.press(screen.getByRole('checkbox'));
  expect(isDisabled(confirmButtonLabel)).toBe(false);
}

describe.each([
  ['tablet', 1024],
  ['phone', 390],
])('VisitorKioskScreen on %s', (layout, width) => {
  const onExit = jest.fn();

  beforeEach(async () => {
    mockWindow.width = width;
    onExit.mockClear();
    useVisitorStore.getState().resetVisitors();
    await render(<VisitorKioskScreen onExit={onExit} />);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('renders Welcome hub, centered brand, icon-only left Exit, Help modal, and grounded footer without status dots', async () => {
    ['New Visitor', 'Pre-registered', 'Sign Out', 'Help'].forEach(name =>
      expect(button(name)).toBeTruthy(),
    );
    expect(screen.getByText('Welcome to GatePass')).toBeTruthy();
    expect(screen.getByTestId('kiosk-header-brand')).toBeTruthy();
    expect(screen.queryByTestId('kiosk-site-badge')).toBeNull();
    expect(screen.queryByTestId('kiosk-counter-onsite')).toBeNull();
    expect(screen.queryByTestId('kiosk-counter-preregistered')).toBeNull();
    expect(screen.getByText('3 today')).toBeTruthy();

    expect(button('Exit Kiosk')).toBeTruthy();
    expect(screen.queryByText(/^Exit$/u)).toBeNull();
    expect(screen.queryByText(/^Exit Kiosk$/u)).toBeNull();
    expect(
      screen.getByText('Secured by GatePass · Need assistance? Tap Help'),
    ).toBeTruthy();

    await press('Help');
    expect(screen.getByText(/Main Reception Desk/u)).toBeTruthy();
    expect(screen.getByText(/Emergency & Evacuation Notice/u)).toBeTruthy();
    await press('Got it');

    await press('Exit Kiosk');
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  test('renders icon-only Back without Cancel, and sticky bottom bar on phone only', async () => {
    await press('New Visitor');
    expect(screen.getByTestId('kiosk-header-brand')).toBeTruthy();
    expect(button('Back')).toBeTruthy();
    expect(screen.queryByText(/^Back$/u)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    expect(screen.queryByTestId('kiosk-bottom-bar') !== null).toBe(
      layout === 'phone',
    );
  });

  test('completes full New Visitor group flow with 3/5/7 quick select, OTP, custom Other reason, skipped face capture, T&C, Review, and QR badge', async () => {
    // Step 1: Visit Type + Group Quick Select 3 / 5 / 7 + validation
    await press('New Visitor');
    expect(screen.getByText('Step 1 of 7')).toBeTruthy();
    expect(isDisabled('Continue')).toBe(true);

    await choose(/Visit as Group/u);
    await press('Select group of 5');
    expect(screen.getByLabelText('Group size').props.value).toBe('5');
    await press('Select group of 7');
    expect(screen.getByLabelText('Group size').props.value).toBe('7');
    await press('Select group of 3');
    expect(screen.getByLabelText('Group size').props.value).toBe('3');

    await type('Group size', '1');
    expect(isDisabled('Continue')).toBe(true);
    await type('Group size', '4');
    await type('Co-visitor names (optional)', 'Rohan Dias, Elena Cruz');
    await press('Continue');

    // Step 2: Mobile validation + OTP gating + Personal Info
    expect(screen.getByText('Step 2 of 7')).toBeTruthy();
    await press('Continue');
    expect(screen.getByText(/Enter a valid mobile number/u)).toBeTruthy();
    await type('Mobile number', '0779998877');
    await press('Continue');

    expect(isDisabled('Verify Code')).toBe(true);
    await type('6-digit mobile verification code', '000000');
    await press('Verify Code');
    expect(screen.getByText(/Incorrect verification code/u)).toBeTruthy();
    await type('6-digit mobile verification code', '123456');
    await press('Verify Code');

    // Personal Details inline validation
    await press('Continue');
    expect(screen.getByText('Enter your full name.')).toBeTruthy();
    await type('Full name', 'Jo Smith');
    await type('Email (optional)', 'bad-email');
    await fireEvent(screen.getByLabelText('Email (optional)'), 'blur');
    expect(screen.getByText(/Enter a valid email address/u)).toBeTruthy();
    await type('Email (optional)', 'jo@acme.example.com');
    await press('Continue');

    // Step 3: Visit Information Form + Tablet live summary + Other reason validation
    expect(screen.getByText('Step 3 of 7')).toBeTruthy();
    expect(screen.queryByTestId('visit-live-summary') !== null).toBe(
      layout === 'tablet',
    );
    await press('Continue');
    expect(
      screen.getByText('Enter your company or organization.'),
    ).toBeTruthy();
    expect(screen.getByText('Select who you are visiting.')).toBeTruthy();
    expect(screen.getByText('Select the reason for your visit.')).toBeTruthy();

    await type('Company', 'Acme Engineering');
    await choose(/Other host/u);
    await type('Host name', 'Sam Lee');
    await choose('Other');

    // Other reason requires custom explanation
    await press('Continue');
    expect(screen.getByText('Specify your reason for visiting.')).toBeTruthy();
    await type('Specify reason', 'Generator load test');
    await press('Continue');

    // Step 4: Optional Face Capture -> Skip
    expect(screen.getByText('Step 4 of 7')).toBeTruthy();
    expect(screen.getByText('Remove glasses and hat')).toBeTruthy();
    expect(screen.getByText('Look straight at the camera')).toBeTruthy();
    expect(screen.getByText('Keep your face inside the frame')).toBeTruthy();
    expect(screen.getByText('Stay still during capture')).toBeTruthy();
    await press('Skip');

    // Step 5: Terms & Conditions gating
    expect(screen.getByText('Step 5 of 7')).toBeTruthy();
    await acceptTerms('Continue to Review');
    await press('Continue to Review');

    // Step 6: Review Your Details
    expect(screen.getByText('Step 6 of 7')).toBeTruthy();
    expect(screen.getByText('Review your details')).toBeTruthy();
    expect(screen.getByText('Face photo not provided (skipped)')).toBeTruthy();
    expect(screen.getByText('Jo Smith')).toBeTruthy();
    expect(screen.getByText('Acme Engineering')).toBeTruthy();
    expect(screen.getByText('Sam Lee')).toBeTruthy();
    expect(screen.getByText('Other — Generator load test')).toBeTruthy();
    expect(screen.getByText('Group of 4')).toBeTruthy();
    expect(screen.getByText('Rohan Dias, Elena Cruz')).toBeTruthy();
    await press('Sign In & Print Badge');

    // Step 7: Official Registration QR Badge
    expect(screen.getByText('Step 7 of 7')).toBeTruthy();
    const [visit] = useVisitorStore.getState().visits;
    expect(visit).toMatchObject({
      fullName: 'Jo Smith',
      company: 'Acme Engineering',
      hostName: 'Sam Lee',
      purpose: 'Other',
      customPurpose: 'Generator load test',
      visitType: 'group',
      groupSize: 4,
      coVisitorNames: ['Rohan Dias', 'Elena Cruz'],
      faceCapture: null,
    });
    expect(screen.queryByTestId('badge-face-thumbnail')).toBeNull();
    expect(screen.getByText('Other — Generator load test')).toBeTruthy();
    expect(screen.getByText('Checked In')).toBeTruthy();
    expect(screen.getByText(visit.passId)).toBeTruthy();

    const qrPayload = JSON.parse(screen.getByTestId('qr-code').props.value);
    expect(qrPayload).toMatchObject({
      type: 'VISITOR',
      passId: visit.passId,
      siteId: 'SITE-1',
      status: 'CHECKED_IN',
      groupSize: 4,
    });

    await press('Print Badge');
    expect(screen.getByText(/sent to mock kiosk printer/u)).toBeTruthy();

    await press('Done');
    expect(button('New Visitor')).toBeTruthy();
  });

  test('returning visitor supports inline Edit toggle, face capture 5s countdown + Retake + Use Photo, Review thumbnail, and QR badge', async () => {
    jest.useFakeTimers();

    await openPhoneStep();
    await type('Mobile number', '077 123 4567');
    await press('Continue');

    expect(screen.getByText('Welcome back')).toBeTruthy();
    expect(screen.getByText('nimal@lankalifts.example.com')).toBeTruthy();

    // Toggle inline Edit and update Name & Email before continuing
    await press('Edit');
    expect(screen.getByLabelText('Full name').props.value).toBe(
      'Nimal Jayasuriya',
    );
    await type('Full name', 'Nimal Perera');
    await type('Email (optional)', 'nimal.perera@lankalifts.example.com');
    await press('Done editing');
    expect(screen.getByText('nimal.perera@lankalifts.example.com')).toBeTruthy();
    await press('Continue with these details');

    // Step 3: Company pre-filled from returning profile; pick Host & preset Reason
    expect(screen.getByLabelText('Company').props.value).toBe('Lanka Lifts');
    await choose(/Maya Silva/u);
    await choose('Meeting');
    await press('Continue');

    // Step 4: Face Capture — manual Capture Now -> Retake -> 5s auto-capture -> Use Photo
    expect(screen.getByTestId('face-countdown').props.children).toEqual([
      5,
      's',
    ]);
    await press('Capture Now');
    expect(screen.getByTestId('face-capture-preview')).toBeTruthy();

    await press('Retake');
    expect(screen.getByTestId('face-capture-viewfinder')).toBeTruthy();
    expect(screen.getByTestId('face-countdown').props.children).toEqual([
      5,
      's',
    ]);

    act(() => {
      jest.advanceTimersByTime(5_000);
    });
    expect(screen.getByTestId('face-capture-preview')).toBeTruthy();
    await press('Use Photo');

    // Step 5: T&C -> Step 6: Review with face thumbnail -> Step 7: Badge with face thumbnail
    await acceptTerms('Continue to Review');
    await press('Continue to Review');
    expect(screen.getByTestId('review-face-thumbnail')).toBeTruthy();
    expect(screen.getByText('Badge photo attached')).toBeTruthy();

    await press('Sign In & Print Badge');
    expect(screen.getByTestId('badge-face-thumbnail')).toBeTruthy();
    expect(useVisitorStore.getState().visits[0]).toMatchObject({
      fullName: 'Nimal Perera',
      email: 'nimal.perera@lankalifts.example.com',
      hostName: 'Maya Silva',
      purpose: 'Meeting',
      visitType: 'individual',
    });
    expect(useVisitorStore.getState().visits[0].faceCapture).not.toBeNull();
  });

  test('changing mobile number resets prior returning visitor details', async () => {
    await openPhoneStep();
    await type('Mobile number', '0771234567');
    await press('Continue');
    await press('Back');
    await type('Mobile number', '0779998877');
    await press('Continue');
    await press('Fill demo code');
    await press('Verify Code');
    expect(screen.getByLabelText('Full name').props.value).toBe('');
  });

  test('navigating back to Hub discards draft input', async () => {
    await openPhoneStep();
    await type('Mobile number', '0771234567');
    await press('Back');
    await press('Back');
    await openPhoneStep();
    expect(screen.getByLabelText('Mobile number').props.value).toBe('');
    expect(useVisitorStore.getState().visits).toHaveLength(0);
  });

  test('pre-registered check-in searches by name/code/email, enforces T&C, issues QR badge, and updates pending count', async () => {
    await press('Pre-registered');
    await type('Booking code, phone, email, or name', 'Daniel Wong');
    await press('Find Booking');
    expect(screen.getByText('BK-1002')).toBeTruthy();
    expect(screen.getByText('Civic Safety Training')).toBeTruthy();

    await press('Confirm & Continue');
    await acceptTerms('Generate Pass');
    await press('Generate Pass');

    expect(screen.getByText('Group of 4')).toBeTruthy();
    expect(screen.getByText('Checked In')).toBeTruthy();
    expect(screen.getByTestId('qr-code')).toBeTruthy();

    await press('Done');
    expect(screen.getByText('2 today')).toBeTruthy();
  });

  test('sign-out supports both pass ID search and picking from active list, updating signedOutAt', async () => {
    const firstVisit = checkInVisitor(useVisitorStore.getState().bookings[0]);
    const secondVisit = checkInVisitor(useVisitorStore.getState().bookings[2]);

    await press('Sign Out');
    await type('Pass ID or mobile number', 'VIS-NOTREAL');
    await press('Find My Visit');
    expect(screen.getByText(/No active visit found/u)).toBeTruthy();

    await type('Pass ID or mobile number', firstVisit.passId);
    await press('Find My Visit');
    await press('Confirm Sign Out');

    expect(
      useVisitorStore
        .getState()
        .visits.find(v => v.passId === firstVisit.passId),
    ).toMatchObject({
      status: 'SIGNED_OUT',
    });
    expect(
      useVisitorStore
        .getState()
        .visits.find(v => v.passId === firstVisit.passId)?.signedOutAt,
    ).toBeGreaterThan(0);
    expect(screen.getByText('You’re signed out')).toBeTruthy();
    await press('Done (Return to Hub)');

    await press('Sign Out');
    expect(screen.getByText('Currently on site (1)')).toBeTruthy();
    await press(
      new RegExp(
        `Sign out ${secondVisit.fullName}, pass ${secondVisit.passId}`,
        'u',
      ),
    );
    await press('Confirm Sign Out');
    await press('Done (Return to Hub)');
    expect(
      useVisitorStore
        .getState()
        .visits.filter(v => v.status === 'CHECKED_IN'),
    ).toHaveLength(0);
  });
});
