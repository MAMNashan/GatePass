import React from 'react';
import {
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import {
  CARD_SHADOW,
  COLORS,
  RADIUS,
  SPACING,
  TYPOGRAPHY,
} from '../constants/theme';
import { Icon, IconName } from './icon';

interface VisitorOptionProps {
  label: string;
  description?: string;
  icon?: IconName;
  isSelected: boolean;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}

/** One choice in a single-select list: visit type, host, or purpose. */
export function VisitorOption({
  label,
  description,
  icon,
  isSelected,
  onPress,
  style,
}: VisitorOptionProps) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={description ? `${label}, ${description}` : label}
      accessibilityState={{ checked: isSelected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.option,
        isSelected && styles.optionSelected,
        pressed && styles.pressed,
        style,
      ]}
    >
      {icon ? (
        <View style={[styles.icon, isSelected && styles.iconSelected]}>
          <Icon
            name={icon}
            size={24}
            color={isSelected ? COLORS.white : COLORS.primary}
          />
        </View>
      ) : null}
      <View style={styles.text}>
        <Text style={[styles.label, isSelected && styles.labelSelected]}>
          {label}
        </Text>
        {description ? (
          <Text style={styles.description}>{description}</Text>
        ) : null}
      </View>
      {isSelected ? (
        <Icon name="check" size={18} color={COLORS.primary} strokeWidth={2.8} />
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  option: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    ...CARD_SHADOW,
  },
  optionSelected: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primaryLight,
  },
  pressed: {
    opacity: 0.78,
    transform: [{ scale: 0.99 }],
  },
  icon: {
    width: 48,
    height: 48,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
  },
  iconSelected: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  text: {
    flexShrink: 1,
    flexGrow: 1,
    gap: 2,
  },
  label: {
    ...TYPOGRAPHY.subheading,
    color: COLORS.brandNavy,
  },
  labelSelected: {
    color: COLORS.primaryPressed,
  },
  description: {
    ...TYPOGRAPHY.caption,
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.textSecondary,
  },
});
