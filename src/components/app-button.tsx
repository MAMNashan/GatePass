import React from 'react';
import { StyleProp, ViewStyle } from 'react-native';
import { CustomButton } from './custom-button';

interface AppButtonProps {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: 'glass' | 'primary' | 'secondary' | 'danger' | 'outline' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

export function AppButton({
  label,
  onPress,
  loading = false,
  disabled = false,
  variant = 'primary',
  size = 'lg',
  style,
  accessibilityLabel,
}: AppButtonProps) {
  return (
    <CustomButton
      title={label}
      onPress={onPress}
      loading={loading}
      disabled={disabled}
      variant={variant}
      size={size}
      style={style}
      accessibilityLabel={accessibilityLabel}
    />
  );
}
