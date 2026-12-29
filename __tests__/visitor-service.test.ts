import AsyncStorage from '@react-native-async-storage/async-storage';
import { VISITOR_SITES } from '../src/constants/visitor-config';
import {
  downloadOrShareVisitorBadgePdf,
  generateVisitorBadgePdf,
} from '../src/services/visitor-badge-pdf';
import {
  checkInVisitor,
  createVisitorBadgeQr,
  findActiveVisit,
  findBooking,
  findVisitorProfile,
  isVisitorOnSite,
  searchActiveVisits,
  searchBookings,
  signOutVisitor,
  verifyVisitorOtp,
} from '../src/services/visitor-service';
import { useVisitorStore } from '../src/store/use-visitor-store';
import {
  VisitorCheckIn,
  VisitorPersonalForm,
  VisitorVisitForm,
} from '../src/types/visitor';
import {
  formatVisitPurpose,
  normalizePhone,
  parseCoVisitorNames,
  parseGroupSize,
  parsePreRegisteredQr,
  parseVisitorQrCode,
  validatePersonalDetails,
  validateVisitDetails,
} from '../src/utils/visitor-validation';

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

const STORAGE_KEY = 'gatepass-visitor-storage';

const CHECK_IN: VisitorCheckIn = {
  phone: '+94779998877',
  fullName: 'Jo Smith',
  company: 'Acme Engineering',
  email: 'jo@acme.example.com',
  hostName: 'Maya Silva',
  purpose: 'Meeting',
  customPurpose: null,
  visitType: 'individual',
  groupSize: 1,
  coVisitorNames: [],
  faceCapture: null,
  bookingCode: null,
};

const VALID_PERSONAL: VisitorPersonalForm = {
  fullName: 'Jo Smith',
  phone: '077 999 8877',
  email: '',
};

const VALID_VISIT: VisitorVisitForm = {
  company: 'Acme Engineering',
  hostSelection: 'H002',
  customHostName: '',
  purpose: 'Meeting',
  customPurpose: '',
};

beforeEach(async () => {
  await AsyncStorage.clear();
  useVisitorStore.getState().resetVisitors();
  jest.mocked(AsyncStorage.getItem).mockClear();
  jest.mocked(AsyncStorage.setItem).mockClear();
});

describe('mobile number validation', () => {
  test.each([
    ['0771234567', '+94771234567'],
    ['077 123-4567', '+94771234567'],
    ['+94 77 123 4567', '+94771234567'],
    ['94771234567', '+94771234567'],
    ['0094771234567', '+94771234567'],
    ['+44 7700 900123', '+447700900123'],
    ['4155552671', '+4155552671'],
  ])('normalizes %s to %s', (input, expected) => {
    expect(normalizePhone(input)).toBe(expected);
  });

  test.each(['', '12345', '077123456', '07712345678', '+94112345678', 'abc'])(
    'rejects invalid input "%s"',
    input => {
      expect(normalizePhone(input)).toBeNull();
    },
  );
});

describe('group validation & co-visitor parsing', () => {
  test('requires a whole number from 2 to 50', () => {
    expect(parseGroupSize('2')).toBe(2);
    expect(parseGroupSize('50')).toBe(50);
    expect(['', '0', '1', '51', '2.5', '-3'].map(parseGroupSize)).toEqual([
      null,
      null,
      null,
      null,
      null,
      null,
    ]);
  });

  test('parses comma- and newline-separated co-visitor names', () => {
    expect(
      parseCoVisitorNames('Rohan Dias, Elena Cruz\n Samira Patel , '),
    ).toEqual(['Rohan Dias', 'Elena Cruz', 'Samira Patel']);
    expect(parseCoVisitorNames('   ')).toEqual([]);
  });
});

describe('personal details validation', () => {
  test('accepts valid name and phone without email', () => {
    expect(validatePersonalDetails(VALID_PERSONAL)).toEqual({});
  });

  test('requires name and valid phone, validates email when provided', () => {
    expect(
      Object.keys(
        validatePersonalDetails({
          fullName: '  ',
          phone: '123',
          email: 'bad-email',
        }),
      ).sort(),
    ).toEqual(['email', 'fullName', 'phone']);

    expect(
      validatePersonalDetails({
        ...VALID_PERSONAL,
        email: 'jo@example.com',
      }),
    ).toEqual({});
  });
});

describe('visit details validation & reason formatting', () => {
  test('accepts a complete preset visit form', () => {
    expect(validateVisitDetails(VALID_VISIT)).toEqual({});
  });

  test('requires company, host, and reason', () => {
    const errors = validateVisitDetails({
      company: '',
      hostSelection: null,
      customHostName: '',
      purpose: null,
      customPurpose: '',
    });
    expect(Object.keys(errors).sort()).toEqual(['company', 'host', 'purpose']);
  });

  test('requires custom host name when Other host is selected', () => {
    const form = { ...VALID_VISIT, hostSelection: 'custom' };
    expect(validateVisitDetails(form).host).toBeDefined();
    expect(
      validateVisitDetails({ ...form, customHostName: 'Sam Lee' }),
    ).toEqual({});
  });

  test('requires custom reason text when Other reason is selected', () => {
    const otherForm: VisitorVisitForm = {
      ...VALID_VISIT,
      purpose: 'Other',
      customPurpose: '   ',
    };
    expect(validateVisitDetails(otherForm).customPurpose).toBeDefined();

    const completedOther: VisitorVisitForm = {
      ...otherForm,
      customPurpose: 'Fire extinguisher audit',
    };
    expect(validateVisitDetails(completedOther)).toEqual({});
    expect(formatVisitPurpose('Other', 'Fire extinguisher audit')).toBe(
      'Other — Fire extinguisher audit',
    );
    expect(formatVisitPurpose('Delivery', null)).toBe('Delivery');
  });
});

describe('useVisitorStore & visitor-service', () => {
  test('finds seeded returning visitors and active checked-in visitors by phone in any format', () => {
    const profile = findVisitorProfile('077 123 4567');
    expect(profile).toMatchObject({
      phone: '+94771234567',
      fullName: 'Nimal Jayasuriya',
      company: 'Lanka Lifts',
    });
    expect(profile?.lastVisitAt).toBeGreaterThan(0);

    // Falls back to active visit records even if profiles array was cleared.
    const checkedIn = checkInVisitor(
      { ...CHECK_IN, phone: '+94752960224', fullName: 'Kasun Silva' },
      33_000,
    );
    useVisitorStore.setState({ profiles: [] });
    expect(findVisitorProfile('0752960224')).toEqual({
      phone: checkedIn.phone,
      fullName: 'Kasun Silva',
      company: CHECK_IN.company,
      email: CHECK_IN.email,
      lastVisitAt: 33_000,
    });

    expect(findVisitorProfile('0779998877')).toBeNull();
    expect(findVisitorProfile('not a phone')).toBeNull();
  });

  test('OTP verification accepts only demo code 123456', () => {
    expect(verifyVisitorOtp('123456')).toBe(true);
    expect(verifyVisitorOtp('654321')).toBe(false);
    expect(verifyVisitorOtp('12345')).toBe(false);
  });

  test('check-in issues unique VIS pass, stores optional face capture & custom reason, and builds QR payload', () => {
    const capture = {
      id: 'face-10000',
      capturedAt: 10_000,
      uri: 'kiosk://face-capture/10000',
    };
    const first = checkInVisitor(
      {
        ...CHECK_IN,
        purpose: 'Other',
        customPurpose: 'Roof solar inspection',
        visitType: 'group',
        groupSize: 3,
        coVisitorNames: ['Alex Chen', 'Maya Patel'],
        faceCapture: capture,
      },
      10_000,
    );
    const second = checkInVisitor(
      { ...CHECK_IN, phone: '+94779998866' },
      20_000,
    );

    expect(first).toMatchObject({
      siteId: 'SITE-1',
      status: 'CHECKED_IN',
      checkedInAt: 10_000,
      signedOutAt: null,
      purpose: 'Other',
      customPurpose: 'Roof solar inspection',
      groupSize: 3,
      coVisitorNames: ['Alex Chen', 'Maya Patel'],
      faceCapture: capture,
    });
    expect(first.passId).toMatch(/^VIS-[2-9A-HJ-NP-Z]{6}$/u);
    expect(second.passId).not.toBe(first.passId);

    const savedProfile = findVisitorProfile(CHECK_IN.phone);
    expect(savedProfile).toMatchObject({
      fullName: 'Jo Smith',
      lastVisitAt: 10_000,
    });

    const qrPayload = JSON.parse(createVisitorBadgeQr(first));
    expect(qrPayload).toEqual({
      type: 'VISITOR',
      passId: first.passId,
      siteId: 'SITE-1',
      fullName: 'Jo Smith',
      hostName: 'Maya Silva',
      visitType: 'group',
      groupSize: 3,
      status: 'CHECKED_IN',
      issuedAt: 10_000,
    });
  });

  test('re-checking in updates existing profile without creating duplicates', () => {
    const phone = '+94771234567';
    checkInVisitor({ ...CHECK_IN, phone, company: 'Updated Co' }, 50_000);
    const matches = useVisitorStore
      .getState()
      .profiles.filter(profile => profile.phone === phone);
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({
      company: 'Updated Co',
      lastVisitAt: 50_000,
    });
  });

  test('searches pre-registered bookings by code, phone, email, or name and consumes each once', () => {
    expect(useVisitorStore.getState().bookings).toHaveLength(3);

    const byCode = findBooking('bk-1001');
    expect(findBooking('070 111 2233')).toEqual(byCode);
    expect(findBooking('priya@northwind.example.com')).toEqual(byCode);
    expect(findBooking('Priya Raman')).toEqual(byCode);
    expect(searchBookings('Daniel')).toHaveLength(1);
    expect(searchBookings('gridline.example.com')).toHaveLength(1);

    if (byCode.status !== 'found') {
      throw new Error('Expected sample booking BK-1001 to be found.');
    }

    checkInVisitor(byCode.booking);
    expect(findBooking('BK-1001').status).toBe('already_used');
    expect(searchBookings('')).toHaveLength(2);
    expect(findBooking('BK-9999').status).toBe('not_found');
  });

  test('finds active visits by pass ID, phone, or live search and records signedOutAt once', () => {
    const visit = checkInVisitor(CHECK_IN, 1_000);
    const typedPassId = ` ${visit.passId.toLowerCase()} `;

    expect(findActiveVisit('0779998877').status).toBe('found');
    expect(findActiveVisit(typedPassId).status).toBe('found');
    expect(searchActiveVisits('Jo Smith')).toHaveLength(1);
    expect(isVisitorOnSite(CHECK_IN.phone)).toBe(true);

    const signedOut = signOutVisitor(visit.passId, 5_000);
    const secondAttempt = signOutVisitor(visit.passId, 9_000);

    expect(signedOut).toMatchObject({
      status: 'SIGNED_OUT',
      signedOutAt: 5_000,
    });
    expect(secondAttempt).toBeNull();
    expect(useVisitorStore.getState().visits[0]).toMatchObject({
      status: 'SIGNED_OUT',
      signedOutAt: 5_000,
    });
    expect(searchActiveVisits('')).toHaveLength(0);
    expect(isVisitorOnSite(CHECK_IN.phone)).toBe(false);
    expect(findActiveVisit(visit.passId).status).toBe('already_signed_out');
    expect(findActiveVisit('VIS-NOTREAL').status).toBe('not_found');
  });

  test('persists visitor profiles and visits to AsyncStorage and rehydrates them', async () => {
    const visit = checkInVisitor(CHECK_IN, 12_345);
    const savedRaw = await AsyncStorage.getItem(STORAGE_KEY);
    expect(savedRaw).not.toBeNull();

    useVisitorStore.getState().resetVisitors();
    expect(useVisitorStore.getState().visits).toHaveLength(0);

    await AsyncStorage.setItem(STORAGE_KEY, savedRaw as string);
    await useVisitorStore.persist.rehydrate();

    expect(useVisitorStore.getState().visits).toHaveLength(1);
    expect(useVisitorStore.getState().visits[0]).toMatchObject({
      passId: visit.passId,
      fullName: 'Jo Smith',
      checkedInAt: 12_345,
    });
    expect(useVisitorStore.getState().hasHydrated).toBe(true);
  });

  test('generates a valid Badge PDF containing QR payload, site, zone, and full visitor details', async () => {
    const visit = checkInVisitor(
      {
        ...CHECK_IN,
        siteId: 'SITE-2',
        zoneId: 'S2-WAREHOUSE',
        zoneName: 'Logistics Warehouse',
        purpose: 'Other',
        customPurpose: 'Crane calibration',
        visitType: 'group',
        groupSize: 3,
        coVisitorNames: ['Rohan Dias', 'Elena Cruz'],
      },
      99_000,
    );

    const pdf = generateVisitorBadgePdf(visit);
    expect(pdf.fileName).toBe(`GatePass-Badge-${visit.passId}.pdf`);
    expect(pdf.mimeType).toBe('application/pdf');
    expect(pdf.pdfContent.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf.pdfContent).toContain('%%EOF');
    expect(pdf.pdfContent).toContain(visit.passId);
    expect(pdf.pdfContent).toContain('Jo Smith');
    expect(pdf.pdfContent).toContain('Acme Engineering');
    expect(pdf.pdfContent).toContain('Maya Silva');
    expect(pdf.pdfContent).toContain('SITE-2');
    expect(pdf.pdfContent).toContain('Logistics Warehouse');
    expect(pdf.pdfContent).toContain('Other - Crane calibration');
    expect(pdf.pdfContent).toContain('Group of 3');
    expect(pdf.pdfContent).toContain('Checked In');
    expect(pdf.sizeBytes).toBeGreaterThan(500);
    expect(pdf.base64.length).toBeGreaterThan(500);
    expect(VISITOR_SITES.length).toBe(2);

    const delivered = await downloadOrShareVisitorBadgePdf(visit);
    expect(delivered.fileName).toBe(pdf.fileName);
    expect(delivered.mimeType).toBe('application/pdf');
  });

  test('decodes visitor badge QR (VIS-...), pre-registered QR (BK-...), and plain codes', () => {
    expect(
      parseVisitorQrCode(
        JSON.stringify({
          type: 'VISITOR',
          passId: 'VIS-234ABC',
          siteId: 'SITE-1',
        }),
      ),
    ).toBe('VIS-234ABC');
    expect(
      parsePreRegisteredQr(
        JSON.stringify({ type: 'PRE_REGISTERED', bookingCode: 'bk-1001' }),
      ),
    ).toBe('BK-1001');
    expect(
      parsePreRegisteredQr(JSON.stringify({ visitorId: ' bk-1002 ' })),
    ).toBe('BK-1002');
    expect(parsePreRegisteredQr('bk-1003')).toBe('BK-1003');
    expect(parsePreRegisteredQr('')).toBeNull();
    expect(parsePreRegisteredQr('{invalid json')).toBeNull();
  });

  test('cross-looks up active pre-registered visits by both VIS-... pass ID and BK-... booking code', () => {
    const booking = useVisitorStore.getState().bookings[0]; // BK-1001
    const activeVisit = checkInVisitor(booking, 2_000);

    // Sign Out finds the active visit by both VIS-... and BK-1001
    expect(findActiveVisit(activeVisit.passId)).toEqual({
      status: 'found',
      visit: activeVisit,
    });
    expect(findActiveVisit('bk-1001')).toEqual({
      status: 'found',
      visit: activeVisit,
    });
    expect(searchActiveVisits('BK-1001')).toHaveLength(1);
    expect(searchActiveVisits(activeVisit.passId)).toHaveLength(1);

    // Pre-registered lookup recognizes the linked VIS-... pass ID as already used
    expect(findBooking(activeVisit.passId).status).toBe('already_used');
  });
});
