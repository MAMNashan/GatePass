import React from 'react';
import { View } from 'react-native';
import { getMqttIndicatorState } from '../api/services/mqtt-service';
import { useAlarmStore } from '../store/use-alarm-store';
import { MqttConnectionStatus, MqttIndicatorState } from '../types/gatepass';
import { BadgeTone, StatusBadge } from './status-badge';

interface IndicatorConfig {
  label: string;
  tone: BadgeTone;
}

const INDICATOR_CONFIG: Record<MqttIndicatorState, IndicatorConfig> = {
  connected: { label: 'Connected', tone: 'success' },
  reconnecting: { label: 'Reconnecting', tone: 'warning' },
  offline: { label: 'Offline', tone: 'neutral' },
};

interface MqttStatusIndicatorProps {
  /** Optional explicit status override; defaults to live Zustand MQTT status. */
  status?: MqttConnectionStatus;
}

export function MqttStatusIndicator({ status }: MqttStatusIndicatorProps) {
  const storeStatus = useAlarmStore(state => state.mqttStatus);
  const indicatorState = getMqttIndicatorState(status ?? storeStatus);
  const { label, tone } = INDICATOR_CONFIG[indicatorState];

  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={`MQTT ${label}`}
      testID="mqtt-status-indicator"
    >
      <StatusBadge label={label} tone={tone} />
    </View>
  );
}
