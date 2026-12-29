import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { VISITOR_CONFIG } from '../constants/visitor-config';
import { useKioskLayout } from '../hooks/use-kiosk-layout';
import {
  VisitorPersonalErrors,
  VisitorPersonalForm,
  VisitorProfile,
} from '../types/visitor';
import { formatDateTime } from '../utils/date-formatter';
import { getInitials } from '../utils/get-initials';
import { validatePersonalDetails } from '../utils/visitor-validation';
import { AppButton } from './app-button';
import { AppTextInput } from './app-text-input';
import { CustomCard } from './custom-card';
import { Icon } from './icon';
import { OtpCodeInput } from './otp-code-input';
import { VisitorInfoRows } from './visitor-info-rows';
import { VisitorKioskShell, VisitorStepProgress } from './visitor-kiosk-shell';
import { VisitorNotice } from './visitor-notice';

interface StepProps {
  progress: VisitorStepProgress;
  onBack: () => void;
}

interface VisitorPhoneStepProps extends StepProps {
  phone: string;
  onChangePhone: (value: string) => void;
  error: string | null;
  onContinue: () => void;
}

export function VisitorPhoneStep({
  phone,
  onChangePhone,
  error,
  onContinue,
  ...shellProps
}: VisitorPhoneStepProps) {
  const { isTablet } = useKioskLayout();

  return (
    <VisitorKioskShell
      {...shellProps}
      title="Enter your mobile number"
      description="We’ll check our visitor directory for your saved details or send a quick verification code."
      footer={
        <AppButton label="Continue" variant="glass" onPress={onContinue} />
      }
    >
      <CustomCard style={[styles.card, isTablet && styles.cardTablet]}>
        <AppTextInput
          label="Mobile number"
          value={phone}
          onChangeText={onChangePhone}
          error={error}
          helperText="Enter a local mobile number (e.g. 077 123 4567) or international format (+1...)."
          placeholder="077 123 4567"
          keyboardType="phone-pad"
          autoCorrect={false}
          // Shared kiosk should never autofill the previous visitor's number.
          autoComplete="off"
          maxLength={20}
          onSubmitEditing={onContinue}
        />
        <VisitorNotice message="Demo returning visitor numbers: 077 123 4567, 071 234 5678, or 076 555 0123." />
      </CustomCard>
    </VisitorKioskShell>
  );
}

type PersonalField = keyof VisitorPersonalErrors;

const ALL_PERSONAL_TOUCHED: Record<PersonalField, boolean> = {
  fullName: true,
  phone: true,
  email: true,
};

interface VisitorReturningStepProps extends StepProps {
  profile: VisitorProfile;
  personal: VisitorPersonalForm;
  isCurrentlyOnSite: boolean;
  onChangePersonal: (changes: Partial<VisitorPersonalForm>) => void;
  onContinue: () => void;
}

export function VisitorReturningStep({
  profile,
  personal,
  isCurrentlyOnSite,
  onChangePersonal,
  onContinue,
  ...shellProps
}: VisitorReturningStepProps) {
  const { isTablet } = useKioskLayout();
  const [isEditing, setIsEditing] = useState(false);
  const [touched, setTouched] = useState<
    Partial<Record<PersonalField, boolean>>
  >({});

  const errors = validatePersonalDetails(personal);
  const isValid = Object.keys(errors).length === 0;
  const touch = (field: PersonalField) =>
    setTouched(current => ({ ...current, [field]: true }));
  const getError = (field: PersonalField) =>
    touched[field] ? errors[field] : null;

  const displayName = personal.fullName.trim() || profile.fullName;
  const initials = getInitials(displayName);
  const buttonStyle = isTablet ? styles.flex : undefined;

  const handleToggleEdit = () => {
    if (isEditing && !isValid) {
      setTouched(ALL_PERSONAL_TOUCHED);
      return;
    }
    setIsEditing(current => !current);
  };

  const handleContinue = () => {
    if (!isValid) {
      setIsEditing(true);
      setTouched(ALL_PERSONAL_TOUCHED);
      return;
    }
    onContinue();
  };

  return (
    <VisitorKioskShell
      {...shellProps}
      title="Welcome back"
      description="We found your saved visitor profile. Continue with these details or edit them before proceeding."
      footer={
        <View style={[styles.actions, isTablet && styles.actionsTablet]}>
          <AppButton
            label={isEditing ? 'Done editing' : 'Edit'}
            icon={isEditing ? 'check' : 'pencil'}
            variant="outline"
            onPress={handleToggleEdit}
            style={buttonStyle}
          />
          <AppButton
            label="Continue with these details"
            icon="check"
            variant="glass"
            onPress={handleContinue}
            style={buttonStyle}
          />
        </View>
      }
    >
      <CustomCard
        style={[styles.returningCard, isTablet && styles.cardTablet]}
        testID="visitor-profile-found-card"
      >
        <View style={styles.returningHeader}>
          <View style={styles.avatarCircle} testID="visitor-profile-avatar">
            <Text style={styles.avatarInitials}>{initials}</Text>
          </View>
          <View style={styles.flex}>
            <Text style={styles.foundOverline}>Visitor Profile Found</Text>
            <Text style={styles.foundName}>{displayName}</Text>
            {profile.company ? (
              <Text style={styles.foundCompany}>{profile.company}</Text>
            ) : null}
          </View>
        </View>

        {isCurrentlyOnSite ? (
          <VisitorNotice message="Currently checked in on site. You can still review, edit, or continue with your details below." />
        ) : null}

        {isEditing ? (
          <View style={styles.editForm}>
            <AppTextInput
              label="Full name *"
              accessibilityLabel="Full name"
              value={personal.fullName}
              onChangeText={fullName => onChangePersonal({ fullName })}
              onBlur={() => touch('fullName')}
              error={getError('fullName')}
              autoCapitalize="words"
              autoComplete="off"
              autoCorrect={false}
              maxLength={80}
            />
            <AppTextInput
              label="Phone *"
              accessibilityLabel="Phone"
              value={personal.phone}
              onChangeText={phone => onChangePersonal({ phone })}
              onBlur={() => touch('phone')}
              error={getError('phone')}
              keyboardType="phone-pad"
              autoComplete="off"
              autoCorrect={false}
              maxLength={20}
            />
            <AppTextInput
              label="Email (optional)"
              accessibilityLabel="Email (optional)"
              value={personal.email}
              onChangeText={email => onChangePersonal({ email })}
              onBlur={() => touch('email')}
              error={getError('email')}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="off"
              autoCorrect={false}
              maxLength={120}
            />
          </View>
        ) : (
          <VisitorInfoRows
            rows={[
              { label: 'Full Name', value: personal.fullName },
              { label: 'Phone Number', value: personal.phone },
              {
                label: 'Email Address',
                value: personal.email.trim() || 'Not provided',
              },
              ...(profile.lastVisitAt
                ? [
                    {
                      label: 'Last visit',
                      value: formatDateTime(profile.lastVisitAt),
                    },
                  ]
                : []),
            ]}
          />
        )}
      </CustomCard>
    </VisitorKioskShell>
  );
}

interface VisitorOtpStepProps extends StepProps {
  phone: string;
  code: string;
  onChangeCode: (value: string) => void;
  error: string | null;
  onVerify: () => void;
}

export function VisitorOtpStep({
  phone,
  code,
  onChangeCode,
  error,
  onVerify,
  ...shellProps
}: VisitorOtpStepProps) {
  const { isTablet } = useKioskLayout();

  return (
    <VisitorKioskShell
      {...shellProps}
      title="Verify your mobile number"
      description={`Enter the 6-digit verification code sent to ${phone}.`}
      footer={
        <AppButton
          label="Verify Code"
          icon="shield"
          variant="glass"
          onPress={onVerify}
          disabled={code.length !== 6}
        />
      }
    >
      <CustomCard style={[styles.card, isTablet && styles.cardTablet]}>
        <View style={isTablet && styles.otpContainerTablet}>
          <OtpCodeInput
            value={code}
            onChange={onChangeCode}
            error={error}
            accessibilityLabel="6-digit mobile verification code"
            accessibilityHint="Enter the six-digit verification code for your mobile number"
          />
        </View>
        <View style={styles.devHelperBox}>
          <View style={styles.devHelperText}>
            <Icon name="info" size={18} color={COLORS.primary} />
            <Text style={styles.devHelperLabel}>
              Dev helper: No SMS is sent in mock mode. Use demo code{' '}
              <Text style={styles.devCode}>{VISITOR_CONFIG.DEMO_OTP}</Text>.
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Fill demo code"
            onPress={() => onChangeCode(VISITOR_CONFIG.DEMO_OTP)}
            style={({ pressed }) => [
              styles.fillDemoButton,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.fillDemoText}>Use 123456</Text>
          </Pressable>
        </View>
      </CustomCard>
    </VisitorKioskShell>
  );
}

interface VisitorPersonalStepProps extends StepProps {
  personal: VisitorPersonalForm;
  onChangePersonal: (changes: Partial<VisitorPersonalForm>) => void;
  groupLabel: string | null;
  onContinue: () => void;
}

export function VisitorPersonalStep({
  personal,
  onChangePersonal,
  groupLabel,
  onContinue,
  ...shellProps
}: VisitorPersonalStepProps) {
  const { isTablet } = useKioskLayout();
  const [touched, setTouched] = useState<
    Partial<Record<PersonalField, boolean>>
  >({});

  const errors = validatePersonalDetails(personal);
  const isValid = Object.keys(errors).length === 0;
  const touch = (field: PersonalField) =>
    setTouched(current => ({ ...current, [field]: true }));
  const getError = (field: PersonalField) =>
    touched[field] ? errors[field] : null;

  const handleContinue = () => {
    if (!isValid) {
      setTouched(ALL_PERSONAL_TOUCHED);
      return;
    }
    onContinue();
  };

  return (
    <VisitorKioskShell
      {...shellProps}
      title="Your personal details"
      description={
        groupLabel
          ? `${groupLabel}. Enter the lead visitor’s contact information.`
          : 'Enter your name, phone number, and optional email address.'
      }
      footer={
        <AppButton label="Continue" variant="glass" onPress={handleContinue} />
      }
    >
      <CustomCard style={[styles.card, isTablet && styles.cardTablet]}>
        <AppTextInput
          label="Full name *"
          accessibilityLabel="Full name"
          value={personal.fullName}
          onChangeText={fullName => onChangePersonal({ fullName })}
          onBlur={() => touch('fullName')}
          error={getError('fullName')}
          placeholder="e.g. Jordan Taylor"
          autoCapitalize="words"
          autoComplete="off"
          autoCorrect={false}
          maxLength={80}
        />
        <AppTextInput
          label="Phone *"
          accessibilityLabel="Phone"
          value={personal.phone}
          onChangeText={phone => onChangePersonal({ phone })}
          onBlur={() => touch('phone')}
          error={getError('phone')}
          keyboardType="phone-pad"
          autoComplete="off"
          autoCorrect={false}
          maxLength={20}
        />
        <AppTextInput
          label="Email (optional)"
          accessibilityLabel="Email (optional)"
          value={personal.email}
          onChangeText={email => onChangePersonal({ email })}
          onBlur={() => touch('email')}
          error={getError('email')}
          placeholder="name@company.com"
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="off"
          autoCorrect={false}
          maxLength={120}
        />
      </CustomCard>
    </VisitorKioskShell>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  card: {
    gap: SPACING.lg,
  },
  cardTablet: {
    padding: SPACING.xl,
    borderRadius: RADIUS.xl,
  },
  returningCard: {
    gap: SPACING.md,
  },
  returningHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md + 2,
    paddingBottom: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  avatarCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: COLORS.brandNavy,
    borderWidth: 2,
    borderColor: COLORS.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    ...TYPOGRAPHY.heading,
    fontSize: 18,
    color: COLORS.white,
    letterSpacing: 0.6,
  },
  foundOverline: {
    ...TYPOGRAPHY.overline,
    color: COLORS.primary,
    letterSpacing: 1.1,
  },
  foundName: {
    ...TYPOGRAPHY.title,
    color: COLORS.brandNavy,
  },
  foundCompany: {
    ...TYPOGRAPHY.caption,
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  editForm: {
    gap: SPACING.md,
    paddingTop: SPACING.xs,
  },
  actions: {
    // Primary action on top on phones.
    flexDirection: 'column-reverse',
    gap: SPACING.sm,
  },
  actionsTablet: {
    flexDirection: 'row',
    gap: SPACING.lg,
  },
  otpContainerTablet: {
    maxWidth: 460,
    width: '100%',
    alignSelf: 'center',
  },
  devHelperBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: SPACING.md,
    padding: SPACING.md + 2,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
  },
  devHelperText: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    flex: 1,
    minWidth: 200,
  },
  devHelperLabel: {
    ...TYPOGRAPHY.caption,
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textSecondary,
    flex: 1,
  },
  devCode: {
    ...TYPOGRAPHY.mono,
    color: COLORS.brandNavy,
  },
  fillDemoButton: {
    minHeight: 48,
    paddingHorizontal: SPACING.md + 2,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fillDemoText: {
    ...TYPOGRAPHY.label,
    color: COLORS.primary,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.76,
  },
});
