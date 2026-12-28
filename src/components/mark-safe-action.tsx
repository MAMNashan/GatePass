import React from 'react';
import { AppButton } from './app-button';
import { StatusBadge } from './status-badge';

interface MarkSafeActionProps {
  workerName: string;
  isSafe: boolean;
  onPress: () => void;
}

/** Marks one worker safe, or shows that they already are. */
export function MarkSafeAction({
  workerName,
  isSafe,
  onPress,
}: MarkSafeActionProps) {
  return isSafe ? (
    <StatusBadge label="Safe" tone="success" />
  ) : (
    <AppButton
      label="Mark safe"
      accessibilityLabel={`Mark ${workerName} safe`}
      size="sm"
      onPress={onPress}
    />
  );
}
