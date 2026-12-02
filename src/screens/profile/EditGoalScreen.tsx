import React, { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import Screen from '../../components/common/Screen';
import ScreenHeader from '../../components/common/ScreenHeader';
import Input from '../../components/common/Input';
import Button from '../../components/common/Button';
import SelectField from '../../components/forms/SelectField';
import EmptyState from '../../components/common/EmptyState';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import {
  createPlan,
  loadUserData,
  saveGoalData,
  saveProfileData,
} from '../../store/slices/dataSlice';
import { goalSchema } from '../../utils/validation';
import {
  CONTINUE_WITH_LEAN_GAIN,
  OVERWEIGHT_WEIGHT_GAIN_MESSAGE,
  SWITCH_TO_WEIGHT_LOSS,
  TARGET_WEIGHT_GAIN_MESSAGE,
  TARGET_WEIGHT_LOSS_MESSAGE,
  UNDERWEIGHT_WEIGHT_LOSS_MESSAGE,
  validateGoalSafety,
} from '../../utils/goalValidation';
import { calculateDailyTargets, bmi } from '../../utils/nutrition';
import { fetchFoods } from '../../services/data/api';
import { heightToFeetInches, targetWeightDisplay, targetWeightToKg, targetWeightUnitLabel } from '../../utils/measurements';
import { feetInchesToCm, kgToLb, lbToKg } from '../../utils/units';
import { useAppTheme } from '../../theme';
import type { ActivityLevel, GoalType, Profile, UnitSystem } from '../../types';
import type { RootStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'EditGoal'>;

export default function EditGoalScreen({ navigation }: Props) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { goal, profile, preferences, budget, foods } = useAppSelector(state => state.data);
  const session = useAppSelector(state => state.auth.session);
  const userId = session?.user.id ?? 'demo-user';

  const [goalType, setGoalType] = useState<GoalType>(goal?.goalType ?? 'maintain');
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>(goal?.activityLevel ?? 'moderate');
  // This screen used to label every field cm/kg and store the typed value
  // as kg, whatever the user's unit setting was — an imperial user typing
  // 143 lb as a target ended up with a 143 kg target. All three fields
  // are now shown in the profile's unit system and converted to metric
  // (cm/kg) before validation and saving.
  const units: UnitSystem = profile?.units ?? 'metric';
  const initialHeight = heightToFeetInches(profile?.heightCm ?? 170);
  const [targetWeight, setTargetWeight] = useState(
    String(targetWeightDisplay(goal?.targetWeightKg ?? profile?.weightKg ?? 70, units)),
  );
  const [weight, setWeight] = useState(
    String(units === 'imperial' ? kgToLb(profile?.weightKg ?? 70) : Math.round((profile?.weightKg ?? 70) * 10) / 10),
  );
  const [heightCm, setHeightCm] = useState(String(profile?.heightCm ?? 170));
  const [heightFeet, setHeightFeet] = useState(String(initialHeight.feet));
  const [heightInches, setHeightInches] = useState(String(initialHeight.inches));
  const [goalMode, setGoalMode] = useState(goal?.goalMode ?? 'standard');
  const [overweightGainConfirmed, setOverweightGainConfirmed] = useState(
    goal?.goalMode === 'lean_gain' || goal?.goalMode === 'recomp',
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (!profile) {
    return (
      <Screen>
        <ScreenHeader title={t('profile.editGoal')} onBack={() => navigation.goBack()} />
        <EmptyState icon="flag-outline" title={t('common.notAvailable')} />
      </Screen>
    );
  }

  const currentWeight =
    units === 'imperial' ? lbToKg(Number(weight) || 0) : Number(weight) || profile.weightKg;
  const currentHeight =
    units === 'imperial'
      ? feetInchesToCm(Number(heightFeet) || 0, Number(heightInches) || 0)
      : Number(heightCm) || profile.heightCm;
  const canonicalTargetWeightKg = targetWeightToKg(Number(targetWeight) || 0, units);
  const bmiValue = bmi(currentWeight, currentHeight);
  const unsafeWeightLoss = bmiValue <= 18.5;

  const showOverweightWarning = () => {
    Alert.alert(t('common.warning'), OVERWEIGHT_WEIGHT_GAIN_MESSAGE, [
      {
        text: SWITCH_TO_WEIGHT_LOSS,
        onPress: () => {
          setGoalType('loss');
          setTargetWeight(String(targetWeightDisplay(Math.round(currentWeight * 0.92), units)));
          setGoalMode('standard');
          setOverweightGainConfirmed(false);
        },
      },
      {
        text: CONTINUE_WITH_LEAN_GAIN,
        onPress: () => {
          setOverweightGainConfirmed(true);
          setGoalMode(bmiValue >= 30 ? 'recomp' : 'lean_gain');
        },
      },
    ]);
  };

  const save = async () => {
    const parsed = goalSchema.safeParse({
      goalType,
      targetWeightKg: canonicalTargetWeightKg,
      activityLevel,
      heightCm: currentHeight,
      weightKg: currentWeight,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'errors.invalidNumber');
      return;
    }

    const safety = validateGoalSafety({
      weightKg: currentWeight,
      heightCm: currentHeight,
      goal: goalType,
      targetWeightKg: canonicalTargetWeightKg,
      goalMode,
      confirmedOverweightGain: overweightGainConfirmed,
    });

    if (safety.requiresConfirmation && !overweightGainConfirmed) {
      showOverweightWarning();
      return;
    }
    if (!safety.valid) {
      setError(safety.messages[0] ?? 'errors.invalidNumber');
      return;
    }

    setError(null);
    setSaving(true);
    try {
      const updatedProfile: Profile = {
        ...profile,
        weightKg: currentWeight,
        heightCm: currentHeight,
        updatedAt: new Date().toISOString(),
      };
      await dispatch(saveProfileData({ userId, profile: updatedProfile })).unwrap();

      const updatedGoal = {
        goalType: safety.goal as GoalType,
        targetWeightKg: safety.targetWeightKg,
        activityLevel,
        targetDate: goal?.targetDate ?? null,
        goalMode: safety.goalMode,
        bmi: safety.bmiValue,
      };
      await dispatch(saveGoalData({ userId, goal: updatedGoal })).unwrap();

      const targets = calculateDailyTargets(updatedProfile, updatedGoal);
      let catalogue = foods ?? [];
      if (catalogue.length === 0) {
        catalogue = await fetchFoods(updatedProfile);
      }
      if (preferences && budget) {
        await dispatch(
          createPlan({
            userId,
            profile: updatedProfile,
            goal: updatedGoal,
            preferences,
            budget,
            targets,
            foods: catalogue,
          }),
        ).unwrap();
      }
      await dispatch(loadUserData(userId)).unwrap();
      navigation.goBack();
    } catch {
      Alert.alert(t('common.error'), t('errors.unknown'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen scroll keyboard>
      <ScreenHeader title={t('profile.editGoal')} subtitle={t('onboarding.goalBody')} onBack={() => navigation.goBack()} />
      <Text style={[styles.label, { color: theme.colors.textMuted }]}>{t('onboarding.goalTitle')}</Text>
      <View style={styles.goalRow}>
        {(['loss', 'gain', 'maintain'] as GoalType[]).map(type => (
          <Button
            key={type}
            title={t(`goal.${type}`)}
            size="sm"
            variant={goalType === type ? 'primary' : 'outline'}
            fullWidth={false}
            style={styles.goalButton}
            disabled={type === 'loss' && unsafeWeightLoss}
            onPress={() => {
              if (type === 'loss' && unsafeWeightLoss) {
                return;
              }
              setGoalType(type);
              setOverweightGainConfirmed(false);
              setGoalMode('standard');
              if (type === 'loss') {
                setTargetWeight(String(targetWeightDisplay(Math.round(currentWeight * 0.92), units)));
              } else if (type === 'gain') {
                setTargetWeight(String(targetWeightDisplay(Math.round(currentWeight * 1.08), units)));
              } else {
                setTargetWeight(String(targetWeightDisplay(Math.round(currentWeight), units)));
              }
            }}
          />
        ))}
      </View>
      {unsafeWeightLoss ? (
        <Text style={[styles.warning, { color: theme.colors.warning }]}>
          {t('errors.unsafeWeightLoss')}
        </Text>
      ) : null}
      {goalType === 'gain' && bmiValue >= 25 ? (
        <Text style={[styles.warning, { color: theme.colors.warning }]}>
          {OVERWEIGHT_WEIGHT_GAIN_MESSAGE}
        </Text>
      ) : null}
      {units === 'metric' ? (
        <>
          <Input
            label={`${t('onboarding.height')} (cm)`}
            keyboardType="decimal-pad"
            value={heightCm}
            onChangeText={setHeightCm}
          />
          <Input
            label={`${t('onboarding.weight')} (kg)`}
            keyboardType="decimal-pad"
            value={weight}
            onChangeText={setWeight}
          />
        </>
      ) : (
        <View style={styles.row}>
          <View style={styles.flex}>
            <Input
              label={`${t('onboarding.height')} (ft)`}
              keyboardType="decimal-pad"
              value={heightFeet}
              onChangeText={setHeightFeet}
            />
          </View>
          <View style={styles.gap} />
          <View style={styles.flex}>
            <Input
              label="(in)"
              keyboardType="decimal-pad"
              value={heightInches}
              onChangeText={setHeightInches}
            />
          </View>
          <View style={styles.gap} />
          <View style={styles.flex}>
            <Input
              label={`${t('onboarding.weight')} (lb)`}
              keyboardType="decimal-pad"
              value={weight}
              onChangeText={setWeight}
            />
          </View>
        </View>
      )}
      <Input
        label={`${t('onboarding.targetWeight')} (${targetWeightUnitLabel(units)})`}
        keyboardType="decimal-pad"
        value={targetWeight}
        onChangeText={setTargetWeight}
        error={error ? t(`errors.${error}`, { defaultValue: error }) : undefined}
      />
      <SelectField
        label={t('onboarding.activity')}
        value={activityLevel}
        options={[
          { value: 'sedentary', label: t('activity.sedentary') },
          { value: 'light', label: t('activity.light') },
          { value: 'moderate', label: t('activity.moderate') },
          { value: 'active', label: t('activity.active') },
          { value: 'very_active', label: t('activity.veryActive') },
        ]}
        onChange={value => setActivityLevel(value as ActivityLevel)}
      />
      {error ? (
        <Text style={[styles.warning, { color: theme.colors.danger }]}>
          {t(`errors.${error}`, { defaultValue: error })}
        </Text>
      ) : null}
      <Button title={t('common.save')} loading={saving} onPress={save} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 13, fontWeight: '600', marginBottom: 8 },
  goalRow: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 12 },
  goalButton: { marginRight: 8, marginBottom: 8 },
  warning: { marginBottom: 12, fontWeight: '600' },
  row: { flexDirection: 'row' },
  flex: { flex: 1 },
  gap: { width: 8 },
});
