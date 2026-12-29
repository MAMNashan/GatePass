import {
  PreRegisteredVisit,
  VisitorHost,
  VisitorProfile,
  VisitorSiteInfo,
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
  WELCOME_COUNTDOWN_SECONDS: 5,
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

export const PRE_REGISTERED_SCAN_GUIDE: readonly {
  step: string;
  title: string;
  subtitle: string;
}[] = [
  {
    step: '1',
    title: 'Open the invitation from your host',
    subtitle: 'Locate your GatePass email or SMS confirmation.',
  },
  {
    step: '2',
    title: 'Show the QR code to the camera',
    subtitle: 'Position the code inside the scanner frame.',
  },
  {
    step: '3',
    title: 'Hold steady until it is recognised',
    subtitle: 'Your pre-registered visit loads automatically.',
  },
];

/** Sample reception and emergency guidance details. */
export const SITE_CONTACT = {
  reception: 'Main Reception Desk, Ground Floor Lobby',
  phone: '+94 11 200 0000 (Ext. 100)',
  hours: 'Monday – Friday, 8:00 AM – 6:00 PM',
  assemblyPoint: 'North Gate Assembly Point A (follow green exit signage)',
} as const;

/** Multi-site directory with interactive 3D isometric map zones. */
export const VISITOR_SITES: readonly VisitorSiteInfo[] = [
  {
    id: 'SITE-1',
    name: 'Central Operations Campus',
    address: '145 Industrial Park Ave, Colombo 02',
    operatingHours: 'Monday – Friday, 8:00 AM – 6:00 PM',
    receptionContact: 'Main Reception Desk, Ground Floor Lobby',
    securityPhone: '+94 11 200 0000 (Ext. 100)',
    musterPoint: 'North Gate Assembly Point A',
    emergencyInstructions:
      'If the alarm sounds, exit immediately via the nearest green-marked walkway and report to the Site Manager at North Gate Assembly Point A.',
    defaultZoneId: 'S1-RECEPTION',
    zones: [
      {
        id: 'S1-GATE',
        name: 'Main Gate & Security',
        shortLabel: 'Gate',
        category: 'entry',
        accessLevel: 'Security Checkpoint',
        guidance:
          'Present your digital QR badge or Pass ID to gate security upon entry and departure.',
        x: 92,
        y: 205,
        width: 56,
        depth: 32,
        height: 22,
      },
      {
        id: 'S1-RECEPTION',
        name: 'Reception & Check-In',
        shortLabel: 'Reception',
        category: 'reception',
        accessLevel: 'Public Visitor Lobby',
        guidance:
          'Collect your visitor badge here and wait in the lobby lounge for your host to escort you.',
        x: 184,
        y: 170,
        width: 72,
        depth: 42,
        height: 36,
      },
      {
        id: 'S1-BLOCK-A',
        name: 'Operations Block A',
        shortLabel: 'Block A',
        category: 'building',
        accessLevel: 'Escorted Access Only',
        guidance:
          'High-visibility vest and safety footwear required beyond Level 1. Stay with your host at all times.',
        x: 146,
        y: 102,
        width: 82,
        depth: 46,
        height: 54,
      },
      {
        id: 'S1-BLOCK-B',
        name: 'Engineering Block B',
        shortLabel: 'Block B',
        category: 'building',
        accessLevel: 'Restricted Technical Zone',
        guidance:
          'Host escort mandatory. Photography is prohibited inside electrical and test bays.',
        x: 268,
        y: 112,
        width: 76,
        depth: 44,
        height: 48,
      },
      {
        id: 'S1-PARKING',
        name: 'Visitor Parking Bay',
        shortLabel: 'Parking',
        category: 'parking',
        accessLevel: 'Registered Vehicles',
        guidance:
          'Reverse park in marked blue visitor bays (V1–V20) and keep speed under 15 km/h.',
        x: 288,
        y: 196,
        width: 78,
        depth: 40,
        height: 12,
      },
      {
        id: 'S1-MUSTER',
        name: 'North Assembly Point A',
        shortLabel: 'Muster A',
        category: 'muster',
        accessLevel: 'Emergency Safe Zone',
        guidance:
          'Primary evacuation muster area. Remain here until the Site Manager issues the All Clear.',
        x: 68,
        y: 132,
        width: 58,
        depth: 34,
        height: 14,
      },
    ],
  },
  {
    id: 'SITE-2',
    name: 'Harbor Logistics Terminal',
    address: '88 Port Access Road, Colombo 15',
    operatingHours: 'Daily, 6:00 AM – 10:00 PM',
    receptionContact: 'Terminal Gatehouse & Visitor Desk',
    securityPhone: '+94 11 245 8800 (Ext. 201)',
    musterPoint: 'East Apron Muster Zone B',
    emergencyInstructions:
      'Leave loading bays via yellow pedestrian lanes and assemble at East Apron Muster Zone B for headcount verification.',
    defaultZoneId: 'S2-RECEPTION',
    zones: [
      {
        id: 'S2-GATE',
        name: 'Harbor Entry Gate',
        shortLabel: 'Entry Gate',
        category: 'entry',
        accessLevel: 'Port Security Checkpoint',
        guidance:
          'Check in with terminal security and observe active forklift crossing signals.',
        x: 90,
        y: 204,
        width: 60,
        depth: 34,
        height: 22,
      },
      {
        id: 'S2-RECEPTION',
        name: 'Terminal Reception',
        shortLabel: 'Reception',
        category: 'reception',
        accessLevel: 'Visitor Check-In Area',
        guidance:
          'Collect high-visibility PPE and wait for your logistics coordinator to escort you.',
        x: 186,
        y: 168,
        width: 68,
        depth: 40,
        height: 32,
      },
      {
        id: 'S2-WAREHOUSE',
        name: 'Logistics Warehouse',
        shortLabel: 'Warehouse',
        category: 'building',
        accessLevel: 'PPE Mandatory Zone',
        guidance:
          'Hard hat, hi-vis vest, and closed-toe safety shoes required. Keep inside marked walkways.',
        x: 196,
        y: 96,
        width: 112,
        depth: 52,
        height: 50,
      },
      {
        id: 'S2-PARKING',
        name: 'Visitor & Delivery Bays',
        shortLabel: 'Parking',
        category: 'parking',
        accessLevel: 'Short-Stay Access',
        guidance:
          'Deliveries report to Bay D1–D6; passenger vehicles use marked Visitor Bays.',
        x: 294,
        y: 192,
        width: 74,
        depth: 40,
        height: 12,
      },
      {
        id: 'S2-MUSTER',
        name: 'East Muster Zone B',
        shortLabel: 'Muster B',
        category: 'muster',
        accessLevel: 'Emergency Safe Zone',
        guidance:
          'Designated terminal muster point clear of crane lanes and vehicle traffic.',
        x: 72,
        y: 128,
        width: 62,
        depth: 36,
        height: 14,
      },
    ],
  },
];

export function getVisitorSiteById(siteId?: string | null): VisitorSiteInfo {
  return VISITOR_SITES.find(site => site.id === siteId) ?? VISITOR_SITES[0];
}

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
    siteId: 'SITE-1',
    zoneId: 'S1-RECEPTION',
    zoneName: 'Reception & Check-In',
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
    groupMembers: [
      {
        id: 'GM-1',
        fullName: 'Rohan Dias',
        role: 'Safety Trainer',
        confirmed: true,
      },
      {
        id: 'GM-2',
        fullName: 'Elena Cruz',
        role: 'Compliance Specialist',
        confirmed: true,
      },
      {
        id: 'GM-3',
        fullName: 'Samira Patel',
        role: 'Site Auditor',
        confirmed: true,
      },
    ],
    faceCapture: null,
    siteId: 'SITE-1',
    zoneId: 'S1-BLOCK-A',
    zoneName: 'Operations Block A',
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
    siteId: 'SITE-2',
    zoneId: 'S2-WAREHOUSE',
    zoneName: 'Logistics Warehouse',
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
