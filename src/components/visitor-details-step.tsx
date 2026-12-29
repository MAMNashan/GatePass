import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { APP_CONFIG } from '../constants/config';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import {
  CUSTOM_HOST,
  SAMPLE_VISITOR_HOSTS,
  VISIT_PURPOSES,
} from '../constants/visitor-config';
import { useKioskLayout } from '../hooks/use-kiosk-layout';
import {
  VisitorPersonalForm,
  VisitorVisitErrors,
  VisitorVisitForm,
} from '../types/visitor';
import {
  formatVisitPurpose,
  resolveHostName,
  validateVisitDetails,
} from '../utils/visitor-validation';
import { AppButton } from './app-button';
import { AppTextInput } from './app-text-input';
import { CustomCard } from './custom-card';
import { VisitorInfoRows } from './visitor-info-rows';
import { VisitorKioskShell, VisitorStepProgress } from './visitor-kiosk-shell';
import { VisitorOption } from './visitor-option';

type Field = keyof VisitorVisitErrors;

const ALL_FIELDS_TOUCHED: Record<Field, boolean> = {
  company: true,
  host: true,
  purpose: true,
  customPurpose: true,
};

interface VisitorDetailsStepProps {
  progress: VisitorStepProgress;
  personal: VisitorPersonalForm;
  /** Shown for groups, e.g. "Group of 4", or "Individual". */
  visitTypeLabel: string;
  form: VisitorVisitForm;
  onChange: (changes: Partial<VisitorVisitForm>) => void;
  onContinue: () => void;
  onBack: () => void;
}

export function VisitorDetailsStep({
  progress,
  personal,
  visitTypeLabel,
  form,
  onChange,
  onContinue,
  onBack,
}: VisitorDetailsStepProps) {
  const { isTablet } = useKioskLayout();
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({});
  const errors = validateVisitDetails(form);
  const isValid = Object.keys(errors).length === 0;

  const touch = (field: Field) =>
    setTouched(current => ({ ...current, [field]: true }));
  const getError = (field: Field) => (touched[field] ? errors[field] : null);

  const handleContinue = () => {
    if (!isValid) {
      setTouched(ALL_FIELDS_TOUCHED);
      return;
    }
    onContinue();
  };

  const resolvedHost = resolveHostName(form);
  const resolvedPurpose = formatVisitPurpose(form.purpose, form.customPurpose);

  return (
    <VisitorKioskShell
      title="Visit information"
      description="Enter your company, who you are visiting, and the reason for your visit."
      progress={progress}
      onBack={onBack}
      footer={
        <AppButton label="Continue" variant="glass" onPress={handleContinue} />
      }
    >
      <View style={[styles.layout, isTablet && styles.layoutTablet]}>
        <View style={[styles.formColumn, isTablet && styles.formColumnTablet]}>
          <CustomCard style={[styles.card, isTablet && styles.cardTablet]}>
            <Text accessibilityRole="header" style={styles.heading}>
              Organization
            </Text>
            <AppTextInput
              label="Company *"
              accessibilityLabel="Company"
              value={form.company}
              onChangeText={company => onChange({ company })}
              onBlur={() => touch('company')}
              error={getError('company')}
              placeholder="e.g. Northwind Engineering"
              autoCapitalize="words"
              autoComplete="off"
              autoCorrect={false}
              maxLength={80}
            />
          </CustomCard>

          <CustomCard style={[styles.card, isTablet && styles.cardTablet]}>
            <Text accessibilityRole="header" style={styles.heading}>
              Host *
            </Text>
            <View accessibilityRole="radiogroup" style={styles.list}>
              {SAMPLE_VISITOR_HOSTS.map(host => (
                <VisitorOption
                  key={host.id}
                  label={host.name}
                  description={host.department}
                  isSelected={form.hostSelection === host.id}
                  onPress={() => {
                    onChange({ hostSelection: host.id });
                    touch('host');
                  }}
                />
              ))}
              <VisitorOption
                label="Other host"
                description="Enter host name manually"
                isSelected={form.hostSelection === CUSTOM_HOST}
                onPress={() => onChange({ hostSelection: CUSTOM_HOST })}
              />
            </View>
            {form.hostSelection === CUSTOM_HOST ? (
              <AppTextInput
                label="Host name *"
                accessibilityLabel="Host name"
                value={form.customHostName}
                onChangeText={customHostName => onChange({ customHostName })}
                onBlur={() => touch('host')}
                error={getError('host')}
                placeholder="Enter full name of your host"
                autoCapitalize="words"
                autoComplete="off"
                autoCorrect={false}
                maxLength={80}
              />
            ) : getError('host') ? (
              <Text accessibilityRole="alert" style={styles.inlineError}>
                {getError('host')}
              </Text>
            ) : null}
          </CustomCard>

          <CustomCard style={[styles.card, isTablet && styles.cardTablet]}>
            <Text accessibilityRole="header" style={styles.heading}>
              Reason for visit *
            </Text>
            <View accessibilityRole="radiogroup" style={styles.chips}>
              {VISIT_PURPOSES.map(purpose => (
                <VisitorOption
                  key={purpose}
                  label={purpose}
                  isSelected={form.purpose === purpose}
                  onPress={() => {
                    onChange({ purpose });
                    touch('purpose');
                  }}
                  style={isTablet ? styles.chipTablet : styles.chip}
                />
              ))}
            </View>
            {form.purpose === 'Other' ? (
              <AppTextInput
                label="Specify reason *"
                accessibilityLabel="Specify reason"
                value={form.customPurpose}
                onChangeText={customPurpose => onChange({ customPurpose })}
                onBlur={() => touch('customPurpose')}
                error={getError('customPurpose')}
                placeholder="Describe the purpose of your visit"
                autoCapitalize="sentences"
                autoComplete="off"
                maxLength={100}
              />
            ) : null}
            {getError('purpose') ? (
              <Text accessibilityRole="alert" style={styles.inlineError}>
                {getError('purpose')}
              </Text>
            ) : null}
          </CustomCard>
        </View>

        {/* Side-by-side Live Summary Panel on Tablet */}
        {isTablet ? (
          <CustomCard
            style={[styles.summaryCard, styles.cardTablet]}
            testID="visit-live-summary"
          >
            <Text style={styles.summaryEyebrow}>LIVE SUMMARY</Text>
            <Text style={styles.summaryTitle}>
              {personal.fullName.trim() || 'New Visitor'}
            </Text>
            <VisitorInfoRows
              rows={[
                { label: 'Site', value: APP_CONFIG.CURRENT_SITE_ID },
                { label: 'Visit type', value: visitTypeLabel },
                { label: 'Phone', value: personal.phone },
                {
                  label: 'Email',
                  value: personal.email.trim() || 'Not provided',
                },
                {
                  label: 'Company',
                  value: form.company.trim() || 'Not entered yet',
                },
                {
                  label: 'Host',
                  value: resolvedHost || 'Not selected yet',
                },
                {
                  label: 'Reason',
                  value: resolvedPurpose || 'Not selected yet',
                },
              ]}
            />
          </CustomCard>
        ) : null}
      </View>
    </VisitorKioskShell>
  );
}

const styles = StyleSheet.create({
  layout: {
    gap: SPACING.lg,
  },
  layoutTablet: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.xl,
  },
  formColumn: {
    gap: SPACING.lg,
  },
  formColumnTablet: {
    flex: 3,
  },
  summaryCard: {
    flex: 2,
    gap: SPACING.sm,
  },
  summaryEyebrow: {
    ...TYPOGRAPHY.overline,
    color: COLORS.primary,
    letterSpacing: 1.2,
  },
  summaryTitle: {
    ...TYPOGRAPHY.title,
    color: COLORS.brandNavy,
    marginBottom: SPACING.xs,
  },
  card: {
    gap: SPACING.md,
  },
  cardTablet: {
    padding: SPACING.xl,
    borderRadius: RADIUS.xl,
  },
  heading: {
    ...TYPOGRAPHY.heading,
    color: COLORS.brandNavy,
  },
  list: {
    gap: SPACING.sm,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  chip: {
    flexGrow: 1,
    flexBasis: '45%',
  },
  chipTablet: {
    flexGrow: 1,
    flexBasis: '45%',
  },
  inlineError: {
    ...TYPOGRAPHY.caption,
    color: COLORS.dangerDark,
  },
});
