import {
  PreRegisteredVisit,
  VisitorHost,
  VisitorProfile,
  VisitPurpose,
} from '../types/visitor';

export const VISITOR_CONFIG = {
  TABLET_MIN_WIDTH: 768,
  KIOSK_MAX_WIDTH: 920,
  /** Used to normalize local numbers such as 077 123 4567. */
  COUNTRY_CODE: '94',
  /** Demo OTP code accepted in offline/mock kiosk mode. */
  DEMO_OTP: '123456',
  MIN_GROUP_SIZE: 2,
  MAX_GROUP_SIZE: 50,
  FACE_CAPTURE_SECONDS: 5,
} as const;

export const CUSTOM_HOST = 'custom';

export const VISIT_PURPOSES: readonly VisitPurpose[] = [
  'Meeting',
  'Delivery',
  'Maintenance',
  'Inspection',
  'Interview',
  'Other',
];

export const FACE_CAPTURE_GUIDANCE: readonly {
  id: string;
  title: string;
  subtitle: string;
}[] = [
  {
    id: 'accessories',
    title: 'Remove glasses and hat',
    subtitle: 'Ensure your full face is clearly visible.',
  },
  {
    id: 'gaze',
    title: 'Look straight at the camera',
    subtitle: 'Keep your head level and eyes facing forward.',
  },
  {
    id: 'framing',
    title: 'Keep your face inside the frame',
    subtitle: 'Center your face within the oval guide.',
  },
  {
    id: 'stillness',
    title: 'Stay still during capture',
    subtitle: 'Hold steady while the 5-second timer completes.',
  },
];

/** Sample reception and emergency guidance details. */
export const SITE_CONTACT = {
  reception: 'Main Reception Desk, Ground Floor Lobby',
  phone: '+94 11 200 0000 (Ext. 100)',
  hours: 'Monday – Friday, 8:00 AM – 6:00 PM',
  assemblyPoint: 'North Gate Assembly Point A (follow green exit signage)',
} as const;

export const SAMPLE_VISITOR_HOSTS: readonly VisitorHost[] = [
  { id: 'H001', name: 'Alex Perera', department: 'Site Operations' },
  { id: 'H002', name: 'Maya Silva', department: 'Electrical Safety' },
  { id: 'H003', name: 'Liam Fernando', department: 'Logistics' },
  { id: 'H004', name: 'Nadia Wickrama', department: 'Facilities & EHS' },
];

const DAY_MS = 24 * 60 * 60 * 1000;
const SEED_BASE_TIMESTAMP = 1_767_000_000_000;

export const SAMPLE_VISITOR_PROFILES: readonly VisitorProfile[] = [
  {
    phone: '+94771234567',
    fullName: 'Nimal Jayasuriya',
    company: 'Lanka Lifts',
    email: 'nimal@lankalifts.example.com',
    lastVisitAt: SEED_BASE_TIMESTAMP - 5 * DAY_MS,
  },
  {
    phone: '+94712345678',
    fullName: 'Sara Khan',
    company: 'Brightline Audits',
    email: 'sara.khan@brightline.example.com',
    lastVisitAt: SEED_BASE_TIMESTAMP - 12 * DAY_MS,
  },
  {
    phone: '+94765550123',
    fullName: 'Tom Baker',
    company: 'Swift Couriers',
    email: null,
    lastVisitAt: SEED_BASE_TIMESTAMP - 2 * DAY_MS,
  },
];

export const SAMPLE_PRE_REGISTERED_VISITS: readonly PreRegisteredVisit[] = [
  {
    bookingCode: 'BK-1001',
    scheduledTime: 'Today, 09:30 AM',
    phone: '+94701112233',
    fullName: 'Priya Raman',
    company: 'Northwind Engineering',
    email: 'priya@northwind.example.com',
    hostName: 'Maya Silva',
    purpose: 'Inspection',
    customPurpose: null,
    visitType: 'individual',
    groupSize: 1,
    coVisitorNames: [],
    faceCapture: null,
  },
  {
    bookingCode: 'BK-1002',
    scheduledTime: 'Today, 11:00 AM',
    phone: '+94754445566',
    fullName: 'Daniel Wong',
    company: 'Civic Safety Training',
    email: 'daniel.wong@civictraining.example.com',
    hostName: 'Alex Perera',
    purpose: 'Meeting',
    customPurpose: null,
    visitType: 'group',
    groupSize: 4,
    coVisitorNames: ['Rohan Dias', 'Elena Cruz', 'Samira Patel'],
    faceCapture: null,
  },
  {
    bookingCode: 'BK-1003',
    scheduledTime: 'Today, 02:15 PM',
    phone: '+94778889900',
    fullName: 'Amara Senanayake',
    company: 'GridLine Contractors',
    email: 'amara@gridline.example.com',
    hostName: 'Nadia Wickrama',
    purpose: 'Maintenance',
    customPurpose: null,
    visitType: 'individual',
    groupSize: 1,
    coVisitorNames: [],
    faceCapture: null,
  },
];

export const VISITOR_TERMS: readonly { title: string; body: string }[] = [
  {
    title: 'Wear your badge at all times',
    body: 'Keep your digital or printed visitor badge visible throughout your visit and present it to site security when requested.',
  },
  {
    title: 'Remain accompanied by your host',
    body: 'Do not enter operational areas, electrical rooms, or restricted zones without your designated host.',
  },
  {
    title: 'Use required protective equipment',
    body: 'Wear the PPE required for your destination zone (high-visibility vest, safety footwear, or helmet). Ask reception if unsure.',
  },
  {
    title: 'Follow emergency & evacuation procedures',
    body: 'If the site alarm sounds, stop immediately, exit via the nearest marked route, assemble at North Gate Assembly Point A, and report to the Site Manager.',
  },
  {
    title: 'Photography & confidentiality',
    body: 'Photography, video, or audio recording is not permitted without prior written approval. Treat site operations as confidential.',
  },
  {
    title: 'Report hazards immediately',
    body: 'Notify your host or reception straight away about any injury, unsafe condition, or near miss.',
  },
  {
    title: 'Visitor data & privacy',
    body: 'Information collected at this kiosk is used solely for site access control, safety compliance, and emergency headcount.',
  },
  {
    title: 'Sign out before departing',
    body: 'Sign out at this kiosk when leaving so the site occupancy register remains accurate.',
  },
];
