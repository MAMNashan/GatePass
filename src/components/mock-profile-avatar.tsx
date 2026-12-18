import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';
import { COLORS } from '../constants/theme';

interface MockProfileAvatarProps {
  size: number;
  name: string;
}

/** Small local vector portrait for the sample worker profile. */
export function MockProfileAvatar({ size, name }: MockProfileAvatarProps) {
  return (
    <Svg
      accessibilityLabel={`Profile photo of ${name}`}
      accessible
      height={size}
      testID="mock-profile-avatar"
      viewBox="0 0 64 64"
      width={size}
    >
      <Circle cx="32" cy="32" fill="#E8F0FF" r="32" />
      <Path d="M8 64c2-13 10-20 24-20s22 7 24 20" fill={COLORS.brandBlue} />
      <Path d="M26 40h12v10H26z" fill="#D9A17A" />
      <Circle cx="32" cy="27" fill="#E7B58E" r="14" />
      <Path
        d="M18 27c0-12 5-19 14-19 10 0 15 7 14 20-4-2-7-6-9-10-4 5-10 8-19 9z"
        fill={COLORS.brandNavy}
      />
      <Circle cx="27" cy="28" fill={COLORS.brandNavy} r="1.1" />
      <Circle cx="37" cy="28" fill={COLORS.brandNavy} r="1.1" />
      <Path
        d="M29 35c2 1.5 4 1.5 6 0"
        fill="none"
        stroke="#9A5E4A"
        strokeLinecap="round"
        strokeWidth="1.5"
      />
    </Svg>
  );
}
