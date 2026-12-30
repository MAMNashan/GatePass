import React from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { Share } from 'react-native';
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

jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  NetInfoStateType: {
    none: 'none',
    wifi: 'wifi',
    cellular: 'cellular',
  },
  NetInfoCellularGeneration: {
    '2g': '2g',
    '3g': '3g',
  },
  default: {
    fetch: jest.fn(async () => ({
      type: 'wifi',
      isConnected: true,
      isInternetReachable: true,
      details: {},
    })),
    refresh: jest.fn(async () => ({
      type: 'wifi',
      isConnected: true,
      isInternetReachable: true,
      details: {},
    })),
    addEventListener: jest.fn(() => jest.fn()),
  },
}));

jest.mock('react-native-vision-camera', () => ({
  Camera: {
    getCameraPermissionStatus: () => 'unavailable',
    requestCameraPermission: jest.fn(async () => 'denied'),
  },
}));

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

async function acceptTerms(confirmButtonLabel: string = 'Continue') {
  expect(isDisabled(confirmButtonLabel)).toBe(true);
  await fireEvent.press(screen.getByRole('checkbox'));
  expect(isDisabled(confirmButtonLabel)).toBe(false);
}

describe.each([
  ['tablet', 1024],
  ['phone', 390],
])('VisitorKioskScreen on %s', (layout, width) => {
  const onExit = jest.fn();
  let shareSpy: jest.SpyInstance;

  beforeEach(async () => {
    mockWindow.width = width;
    onExit.mockClear();
    useVisitorStore.getState().resetVisitors();
    shareSpy = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({
        action: Share.sharedAction,
        activityType: undefined,
      });
    await render(<VisitorKioskScreen onExit={onExit} />);
  });

  afterEach(() => {
    shareSpy.mockRestore();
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

  test('completes full 8-step New Visitor flow: T&C -> 3D Site Map -> Review -> Badge PDF -> Welcome with immediate Back to home', async () => {
    // Step 1: Visit Type + Group Quick Select 3 / 5 / 7 + validation
    await press('New Visitor');
    expect(screen.getByText('Step 1 of 8')).toBeTruthy();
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
    expect(screen.getByText('Step 2 of 8')).toBeTruthy();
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

    await press('Continue');
    expect(screen.getByText('Enter your full name.')).toBeTruthy();
    await type('Full name', 'Jo Smith');
    await type('Email (optional)', 'bad-email');
    await fireEvent(screen.getByLabelText('Email (optional)'), 'blur');
    expect(screen.getByText(/Enter a valid email address/u)).toBeTruthy();
    await type('Email (optional)', 'jo@acme.example.com');
    await press('Continue');

    // Step 3: Visit Information Form + Tablet live summary + Other reason validation
    expect(screen.getByText('Step 3 of 8')).toBeTruthy();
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

    await press('Continue');
    expect(screen.getByText('Specify your reason for visiting.')).toBeTruthy();
    await type('Specify reason', 'Generator load test');
    await press('Continue');

    // Step 4: Optional Face Capture -> Skip
    expect(screen.getByText('Step 4 of 8')).toBeTruthy();
    expect(screen.getByText('Remove glasses and hat')).toBeTruthy();
    await press('Skip');

    // Step 5: Terms & Conditions -> Continue to Site Information
    expect(screen.getByText('Step 5 of 8')).toBeTruthy();
    await acceptTerms('Continue');
    await press('Continue');

    // Step 6: Site Information & Interactive 3D Site Map
    expect(screen.getByText('Step 6 of 8')).toBeTruthy();
    expect(screen.getByTestId('site-3d-map')).toBeTruthy();
    expect(screen.getByTestId('sites-available-count')).toBeTruthy();
    expect(screen.getByText('Sites available: 2')).toBeTruthy();

    // Switch to SITE-2, filter zones, select Logistics Warehouse, test Reset then select again
    await press(/Select site SITE-2/u);
    expect(screen.getByText('88 Port Access Road, Colombo 15')).toBeTruthy();
    await press('Filter zones: Buildings');
    await press('Select zone Logistics Warehouse');
    expect(screen.getByText('Logistics Warehouse')).toBeTruthy();
    expect(screen.getByText('PPE Mandatory Zone')).toBeTruthy();

    await press('Reset map');
    expect(screen.getByText('Terminal Reception')).toBeTruthy();
    await press('Select zone Logistics Warehouse');
    await press('Continue');

    // Step 7: Review Your Details persists SITE-2 & Logistics Warehouse
    expect(screen.getByText('Step 7 of 8')).toBeTruthy();
    expect(screen.getByText('Review your details')).toBeTruthy();
    expect(screen.getByText('Face photo not provided (skipped)')).toBeTruthy();
    expect(screen.getByText('SITE-2 · Harbor Logistics Terminal')).toBeTruthy();
    expect(screen.getByText('Logistics Warehouse')).toBeTruthy();
    expect(screen.getByText('Other — Generator load test')).toBeTruthy();
    await press('Sign In & Generate Badge');

    // Step 8: Official Registration QR Badge with persisted Site & Zone
    expect(screen.getByText('Step 8 of 8')).toBeTruthy();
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
      siteId: 'SITE-2',
      zoneId: 'S2-WAREHOUSE',
      zoneName: 'Logistics Warehouse',
    });
    expect(screen.getByText('Logistics Warehouse')).toBeTruthy();
    expect(screen.getByText('Checked In')).toBeTruthy();
    expect(screen.getByText(visit.passId)).toBeTruthy();

    const qrPayload = JSON.parse(screen.getByTestId('qr-code').props.value);
    expect(qrPayload).toMatchObject({
      type: 'VISITOR',
      passId: visit.passId,
      siteId: 'SITE-2',
      zoneId: 'S2-WAREHOUSE',
      status: 'CHECKED_IN',
      groupSize: 4,
    });

    // Print Badge -> Generates PDF & navigates to Welcome Confirmation Screen
    await press('Print Badge');
    await waitFor(() => expect(screen.getByText('Welcome!')).toBeTruthy());
    expect(shareSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByText(`GatePass-Badge-${visit.passId}.pdf`)).toBeTruthy();
    expect(screen.getByText('Collect your badge')).toBeTruthy();
    expect(screen.getByText('Wear it visibly')).toBeTruthy();
    expect(screen.getByText('Meet your host')).toBeTruthy();
    expect(
      screen.getByText(/Sam Lee has been notified you’re here/u),
    ).toBeTruthy();
    expect(
      screen.getByText('Returning to the home screen in 5 seconds'),
    ).toBeTruthy();

    // Immediate "Back to home" button cancels timer & returns to Hub
    await press('Back to home');
    expect(screen.getByText('Welcome to GatePass')).toBeTruthy();
  });

  test('Welcome screen automatically returns to Kiosk Hub after 5-second countdown', async () => {
    jest.useFakeTimers();

    await openPhoneStep();
    await type('Mobile number', '077 123 4567');
    await press('Continue');

    // Toggle inline Edit and update Name & Email before continuing
    await press('Edit');
    await type('Full name', 'Nimal Perera');
    await type('Email (optional)', 'nimal.perera@lankalifts.example.com');
    await press('Done editing');
    await press('Continue with these details');

    // Step 3: Visit Info
    expect(screen.getByLabelText('Company').props.value).toBe('Lanka Lifts');
    await choose(/Maya Silva/u);
    await choose('Meeting');
    await press('Continue');

    // Step 4: Face Capture — Capture Now -> Retake -> 5s auto-capture -> Use Photo
    await press('Capture Now');
    expect(screen.getByTestId('face-capture-preview')).toBeTruthy();
    await press('Retake');
    act(() => {
      jest.advanceTimersByTime(5_000);
    });
    expect(screen.getByTestId('face-capture-preview')).toBeTruthy();
    await press('Use Photo');

    // Step 5: T&C -> Step 6: Site Map (default SITE-1 / Reception) -> Step 7: Review -> Step 8: Badge
    await acceptTerms('Continue');
    await press('Continue');
    expect(screen.getByText('Step 6 of 8')).toBeTruthy();
    await press('Continue');

    expect(screen.getByTestId('review-face-thumbnail')).toBeTruthy();
    await press('Sign In & Generate Badge');
    expect(screen.getByTestId('badge-face-thumbnail')).toBeTruthy();

    await press('Print Badge');
    await waitFor(() => expect(screen.getByText('Welcome!')).toBeTruthy());
    expect(
      screen.getByText(/Maya Silva has been notified you’re here/u),
    ).toBeTruthy();
    expect(
      screen.getByText('Returning to the home screen in 5 seconds'),
    ).toBeTruthy();

    // Advance 3 seconds -> shows 2 seconds remaining
    act(() => {
      jest.advanceTimersByTime(3_000);
    });
    expect(
      screen.getByText('Returning to the home screen in 2 seconds'),
    ).toBeTruthy();

    // Advance final 2 seconds -> automatically returns to Kiosk Hub
    act(() => {
      jest.advanceTimersByTime(2_000);
    });
    expect(screen.getByText('Welcome to GatePass')).toBeTruthy();
  });

  test('shows Visitor Profile Found card for a currently checked-in visitor with Edit and Continue actions', async () => {
    checkInVisitor({
      phone: '+94752960224',
      fullName: 'Kasun Silva',
      company: 'Metro Civil',
      email: null,
      hostName: 'Alex Perera',
      purpose: 'Inspection',
      customPurpose: null,
      visitType: 'individual',
      groupSize: 1,
      coVisitorNames: [],
      faceCapture: null,
      bookingCode: null,
    });

    await openPhoneStep();
    await type('Mobile number', '0752960224');
    await press('Continue');

    expect(screen.getByTestId('visitor-profile-found-card')).toBeTruthy();
    expect(screen.getByTestId('visitor-profile-avatar')).toBeTruthy();
    expect(screen.getByText('Visitor Profile Found')).toBeTruthy();
    expect(screen.getAllByText('Kasun Silva').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('+94752960224')).toBeTruthy();
    expect(screen.getByText('Not provided')).toBeTruthy();
    expect(screen.getByText(/Currently checked in on site/u)).toBeTruthy();

    await press('Edit');
    await type('Email (optional)', 'kasun@metrocivil.example.com');
    await press('Continue with these details');

    expect(screen.getByText('Step 3 of 8')).toBeTruthy();
    expect(screen.getByLabelText('Company').props.value).toBe('Metro Civil');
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

  test('pre-registered group flow: QR scan, Search Again, manual lookup, face capture retake, Group Details, T&C, 3D map, PDF badge, and 5s Welcome auto-return', async () => {
    jest.useFakeTimers();

    await press('Pre-registered');
    expect(screen.getByTestId('prereg-qr-scanner')).toBeTruthy();
    expect(screen.getByText('Open the invitation from your host')).toBeTruthy();
    expect(screen.getByText('Show the QR code to the camera')).toBeTruthy();
    expect(
      screen.getByText('Hold steady until it is recognised'),
    ).toBeTruthy();

    // Scan sample Group QR (BK-1002) -> verify details -> test Search Again
    await press('Scan sample QR BK-1002');
    expect(screen.getByText('Daniel Wong')).toBeTruthy();
    expect(screen.getByText('Civic Safety Training')).toBeTruthy();
    await press('Search Again');

    // Manual Lookup by name (switch to Manual Lookup tab on phone)
    if (layout === 'phone') {
      await fireEvent.press(
        screen.getByRole('tab', { name: 'Manual Lookup' }),
      );
    }
    await type('Booking code, phone, email, or name', 'Daniel Wong');
    await press('Find Booking');
    expect(screen.getByText('Daniel Wong')).toBeTruthy();
    await press('Confirm & Continue');

    // Step 3: Optional Face Capture -> Capture Now -> Retake -> 5s auto-capture -> Use Photo
    expect(screen.getByText('Step 3 of 8')).toBeTruthy();
    await press('Capture Now');
    await press('Retake');
    act(() => {
      jest.advanceTimersByTime(5_000);
    });
    expect(screen.getByTestId('face-capture-preview')).toBeTruthy();
    await press('Use Photo');

    // Step 4: Conditional Group Details is shown for Group pre-registration
    expect(screen.getByText('Step 4 of 8')).toBeTruthy();
    expect(screen.getByTestId('prereg-group-members-card')).toBeTruthy();
    expect(screen.getByText('Rohan Dias')).toBeTruthy();
    expect(screen.getByText('Elena Cruz')).toBeTruthy();
    expect(screen.getByText('Samira Patel')).toBeTruthy();
    await fireEvent.press(
      screen.getByRole('checkbox', { name: /Samira Patel/u }),
    );
    await type(
      'Additional member or group note (optional)',
      'VIP safety observer',
    );
    await press('Continue');

    // Step 5: T&C -> Step 6: 3D Site Map -> Step 7: Review -> Step 8: Badge PDF -> Welcome!
    expect(screen.getByText('Step 5 of 8')).toBeTruthy();
    await acceptTerms('Continue');
    await press('Continue');

    expect(screen.getByText('Step 6 of 8')).toBeTruthy();
    await press('Select zone Engineering Block B');
    await press('Continue');

    expect(screen.getByText('Step 7 of 8')).toBeTruthy();
    expect(screen.getByText('BK-1002')).toBeTruthy();
    expect(screen.getByTestId('review-face-thumbnail')).toBeTruthy();
    expect(screen.getByText('Engineering Block B')).toBeTruthy();
    await press('Sign In & Generate Badge');

    expect(screen.getByText('Step 8 of 8')).toBeTruthy();
    expect(screen.getByText('Group of 4')).toBeTruthy();
    expect(screen.getByText('Engineering Block B')).toBeTruthy();
    expect(screen.getByTestId('qr-code')).toBeTruthy();

    await press('Print Badge');
    await waitFor(() => expect(screen.getByText('Welcome!')).toBeTruthy());
    expect(shareSpy).toHaveBeenCalledTimes(1);
    expect(
      screen.getByText(/Alex Perera has been notified you’re here/u),
    ).toBeTruthy();

    act(() => {
      jest.advanceTimersByTime(5_000);
    });
    expect(screen.getByText('Welcome to GatePass')).toBeTruthy();
    expect(screen.getByText('2 today')).toBeTruthy();
  });

  test('pre-registered individual flow skips Group Details automatically and finishes via Back to home', async () => {
    await press('Pre-registered');
    if (layout === 'phone') {
      await fireEvent.press(
        screen.getByRole('tab', { name: 'Manual Lookup' }),
      );
    }
    await type('Booking code, phone, email, or name', '070 111 2233');
    await press('Find Booking');
    expect(screen.getByText('Priya Raman')).toBeTruthy();
    await press('Confirm & Continue');

    // Step 3: Face Capture -> Skip -> jumps directly to Step 4 of 7 (Terms), skipping Group Details
    expect(screen.getByText('Step 3 of 7')).toBeTruthy();
    await press('Skip');
    expect(screen.getByText('Step 4 of 7')).toBeTruthy();
    expect(screen.queryByTestId('prereg-group-members-card')).toBeNull();

    await acceptTerms('Continue');
    await press('Continue');
    expect(screen.getByText('Step 5 of 7')).toBeTruthy();
    await press('Continue');
    expect(screen.getByText('Step 6 of 7')).toBeTruthy();
    await press('Sign In & Generate Badge');

    expect(screen.getByText('Step 7 of 7')).toBeTruthy();
    await press('Print Badge');
    await waitFor(() => expect(screen.getByText('Welcome!')).toBeTruthy());
    await press('Back to home');
    expect(screen.getByText('Welcome to GatePass')).toBeTruthy();
    expect(screen.getByText('2 today')).toBeTruthy();
  });

  test('sign-out supports QR scanning, BK-... booking code lookup, VIS-... pass ID lookup, and active list selection', async () => {
    const firstVisit = checkInVisitor(useVisitorStore.getState().bookings[0]); // BK-1001
    const secondVisit = checkInVisitor(useVisitorStore.getState().bookings[2]); // BK-1003

    // 1. Sign out first visitor by scanning their active badge QR code directly
    await press('Sign Out');
    expect(screen.getByTestId('signout-qr-scanner')).toBeTruthy();
    await press(`Scan active QR ${firstVisit.passId}`);
    expect(screen.getByTestId('signout-visitor-summary')).toBeTruthy();
    expect(screen.getAllByText(firstVisit.passId).length).toBeGreaterThanOrEqual(
      1,
    );
    expect(screen.getAllByText('BK-1001').length).toBeGreaterThanOrEqual(1);
    await press('Confirm Sign-Out');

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
    expect(screen.getByRole('header', { name: 'Visit Closed' })).toBeTruthy();
    await press('Done (Return to Hub)');

    // 2. Sign out second visitor via Manual Lookup using booking code (BK-1003) & verify active list displays both IDs
    await press('Sign Out');
    if (layout === 'phone') {
      await fireEvent.press(
        screen.getByRole('tab', { name: 'Manual Lookup' }),
      );
    }
    expect(screen.getByText('Currently on site (1)')).toBeTruthy();
    expect(screen.getByText(secondVisit.passId)).toBeTruthy();
    expect(screen.getByText('BK-1003')).toBeTruthy();

    await type('Pass ID or mobile number', 'VIS-NOTREAL');
    await press('Find My Visit');
    expect(screen.getByTestId('signout-error-card')).toBeTruthy();

    await type('Pass ID or mobile number', 'BK-1003');
    await press('Find My Visit');
    expect(screen.getByTestId('signout-visitor-summary')).toBeTruthy();
    await press('Confirm Sign-Out');
    await press('Done (Return to Hub)');

    expect(
      useVisitorStore
        .getState()
        .visits.filter(v => v.status === 'CHECKED_IN'),
    ).toHaveLength(0);
  });
});
