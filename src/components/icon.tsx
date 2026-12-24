import React from 'react';
import {
  Activity,
  Briefcase,
  Building2,
  CalendarDays,
  Camera,
  Check,
  ChevronRight,
  Expand,
  ExternalLink,
  FlaskConical,
  Info,
  IdCard,
  ListChecks,
  LogIn,
  LogOut,
  Mail,
  MapPin,
  QrCode,
  Radio,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  Siren,
  Trash2,
  UserRound,
  UsersRound,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from 'lucide-react-native';
import { COLORS } from '../constants/theme';

const ICONS = {
  qr: QrCode,
  scan: ScanLine,
  activity: Activity,
  siren: Siren,
  check: Check,
  x: X,
  wifiOff: WifiOff,
  refresh: RefreshCw,
  external: ExternalLink,
  camera: Camera,
  checkIn: LogIn,
  checkOut: LogOut,
  trash: Trash2,
  broadcast: Radio,
  user: UserRound,
  usersRound: UsersRound,
  mapPin: MapPin,
  shield: ShieldCheck,
  chevronRight: ChevronRight,
  info: Info,
  flask: FlaskConical,
  expand: Expand,
  mail: Mail,
  briefcase: Briefcase,
  building: Building2,
  idCard: IdCard,
  calendarDays: CalendarDays,
  listChecks: ListChecks,
  volumeOn: Volume2,
  volumeOff: VolumeX,
} as const;

export type IconName = keyof typeof ICONS;

interface IconProps {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
}

export function Icon({
  name,
  size = 22,
  color = COLORS.textPrimary,
  strokeWidth = 2,
}: IconProps) {
  const IconComponent = ICONS[name];

  return <IconComponent size={size} color={color} strokeWidth={strokeWidth} />;
}
