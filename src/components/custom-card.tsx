import React, { ReactNode } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { SURFACES } from '../constants/theme';

interface CustomCardProps {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function CustomCard({ children, style }: CustomCardProps) {
  return <View style={[styles.card, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  card: {
    ...SURFACES.card,
  },
});
