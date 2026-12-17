import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { COLORS } from '../constants/theme';

/**
 * Small line-icon set drawn with react-native-svg (already a dependency),
 * so we do not need an icon font package. All icons use a 24x24 grid.
 */
interface IconShape {
  paths?: string[];
  circles?: Array<[number, number, number]>;
  rects?: Array<[number, number, number, number]>;
}

const ICONS = {
  qr: {
    rects: [
      [3, 3, 7, 7],
      [14, 3, 7, 7],
      [3, 14, 7, 7],
    ],
    paths: ['M14 14h3v3h-3z', 'M18 18h3v3h-3z', 'M20 14h1', 'M14 20h1'],
  },
  scan: {
    paths: [
      'M3 8V5a2 2 0 0 1 2-2h3',
      'M16 3h3a2 2 0 0 1 2 2v3',
      'M21 16v3a2 2 0 0 1-2 2h-3',
      'M8 21H5a2 2 0 0 1-2-2v-3',
      'M7 12h10',
    ],
  },
  activity: {
    circles: [[12, 12, 9]],
    paths: ['M12 7v5l3 2'],
  },
  siren: {
    paths: [
      'M7 18v-5a5 5 0 0 1 10 0v5',
      'M5 18h14v3H5z',
      'M12 2v2',
      'M4.2 5.2l1.4 1.4',
      'M19.8 5.2l-1.4 1.4',
      'M10 13a2 2 0 0 1 2-2',
    ],
  },
  check: { paths: ['M5 12.5l4.5 4.5L19 7.5'] },
  x: { paths: ['M6 6l12 12', 'M18 6L6 18'] },
  wifiOff: {
    paths: [
      'M3 3l18 18',
      'M8.5 16.5a5 5 0 0 1 7 0',
      'M5 12.9a10 10 0 0 1 4.2-2.6',
      'M19 12.9a10 10 0 0 0-2.2-1.6',
      'M2 8.8a15 15 0 0 1 3.6-2.5',
      'M22 8.8A15 15 0 0 0 11 5.1',
      'M12 20h.01',
    ],
  },
  refresh: { paths: ['M20 12a8 8 0 1 1-2.4-5.7', 'M20 4v5h-5'] },
  external: {
    paths: [
      'M14 4h6v6',
      'M20 4l-9 9',
      'M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
    ],
  },
  camera: {
    paths: [
      'M3 8a2 2 0 0 1 2-2h2l2-2h6l2 2h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
    ],
    circles: [[12, 13, 3.5]],
  },
  checkIn: {
    paths: [
      'M10 17l5-5-5-5',
      'M15 12H3',
      'M14 3h5a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-5',
    ],
  },
  checkOut: {
    paths: [
      'M14 17l5-5-5-5',
      'M19 12H8',
      'M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h5',
    ],
  },
  trash: {
    paths: [
      'M4 7h16',
      'M10 11v6',
      'M14 11v6',
      'M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13',
      'M9 7V4h6v3',
    ],
  },
  broadcast: {
    circles: [[12, 12, 2]],
    paths: [
      'M16.2 7.8a6 6 0 0 1 0 8.4',
      'M7.8 16.2a6 6 0 0 1 0-8.4',
      'M19.1 4.9a10 10 0 0 1 0 14.2',
      'M4.9 19.1a10 10 0 0 1 0-14.2',
    ],
  },
  user: {
    circles: [[12, 8, 4]],
    paths: ['M4 21a8 8 0 0 1 16 0'],
  },
  mapPin: {
    paths: ['M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12z'],
    circles: [[12, 9, 2.5]],
  },
  shield: {
    paths: [
      'M12 3l8 3v6c0 4.6-3.4 8.3-8 9-4.6-.7-8-4.4-8-9V6z',
      'M9 12l2 2 4-4',
    ],
  },
  chevronRight: { paths: ['M9 6l6 6-6 6'] },
  info: {
    circles: [[12, 12, 9]],
    paths: ['M12 11v5', 'M12 8h.01'],
  },
  flask: {
    paths: [
      'M9 3h6',
      'M10 3v6l-5 9a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-9V3',
      'M7.5 15h9',
    ],
  },
} satisfies Record<string, IconShape>;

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
  const shape: IconShape = ICONS[name];

  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {shape.rects?.map(([x, y, w, h]) => (
        <Rect key={`r${x}-${y}`} x={x} y={y} width={w} height={h} rx={1.5} />
      ))}
      {shape.circles?.map(([cx, cy, r]) => (
        <Circle key={`c${cx}-${cy}-${r}`} cx={cx} cy={cy} r={r} />
      ))}
      {shape.paths?.map(d => (
        <Path key={d} d={d} />
      ))}
    </Svg>
  );
}
