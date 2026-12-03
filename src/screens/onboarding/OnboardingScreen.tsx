import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Dimensions,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import DateTimePicker, { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { useTranslation } from 'react-i18next';
import i18n from '../../localization/i18n';
import Screen from '../../components/common/Screen';
import Button from '../../components/common/Button';
import Input from '../../components/common/Input';
import SelectField from '../../components/forms/SelectField';
import MultiSelectChips from '../../components/forms/MultiSelectChips';
import TagInput from '../../components/forms/TagInput';
import Chip from '../../components/common/Chip';
import ProgressBar from '../../components/common/ProgressBar';
import Card from '../../components/common/Card';
import {
  ACTIVITY_OPTIONS,
  ALLERGY_OPTIONS,
  CITIES,
  COOKING_CONSTRAINTS,
  CURRENCY_BY_COUNTRY,
  DIET_OPTIONS,
  GOAL_OPTIONS,
  LANGUAGES,
  SEX_OPTIONS,
} from '../../constants/options';
import type {
  ActivityLevel,
  CountryCode,
  DietType,
  FoodItem,
  GoalMode,
  GoalType,
  Language,
  Profile,
  Sex,
  UnitSystem,
  UserBudget,
  UserGoal,
  UserPreferences,
} from '../../types';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { logout } from '../../store/slices/authSlice';
import {
  addWeight,
  createPlan,
  saveBudgetData,
  saveGoalData,
  savePreferencesData,
  saveProfileData,
  setFoods,
} from '../../store/slices/dataSlice';
import { setLanguage, setUnits } from '../../store/slices/settingsSlice';
import { fetchFoods } from '../../services/data/api';
import { budgetSchema, goalSchema, personalInfoSchema, preferencesSchema } from '../../utils/validation';
import {
  CONTINUE_WITH_LEAN_GAIN,
  OVERWEIGHT_WEIGHT_GAIN_MESSAGE,
  SWITCH_TO_WEIGHT_LOSS,
  TARGET_WEIGHT_GAIN_MESSAGE,
  TARGET_WEIGHT_LOSS_MESSAGE,
  UNDERWEIGHT_WEIGHT_LOSS_MESSAGE,
  validateGoalSafety,
} from '../../utils/goalValidation';
import { calculateDailyTargets, calculateAge, bmi, isUnderweightBmi, safeCalorieTarget } from '../../utils/nutrition';
import { feetInchesToCm, formatHeight, formatWeight, kgToLb, lbToKg } from '../../utils/units';
import {
  heightToFeetInches,
  targetWeightDisplay,
  targetWeightToKg,
  targetWeightUnitLabel,
} from '../../utils/measurements';
import { formatMoney, titleCase } from '../../utils/format';
import { getSeedFoods } from '../../constants/foodSeed';
import { checkWeeklyBudget, minimumWeeklyBudget } from '../../utils/budget';
import { isFoodAllowed } from '../../utils/plan';
import { useAppTheme } from '../../theme';

const { width, height } = Dimensions.get('window');
const scale = (size: number) => (width / 375) * size;
const verticalScale = (size: number) => (height / 812) * size;
const moderateScale = (size: number, factor = 0.5) =>
  size + (scale(size) - size) * factor;

interface PersonalForm {
  fullName: string;
  dateOfBirth: string;
  sex: Sex;
  heightCm: string;
  weightKg: string;
  heightFeet: string;
  heightInches: string;
  weightLb: string;
  countryCode: CountryCode;
  city: string;
  language: Language;
  units: UnitSystem;
}

const initialPersonal: PersonalForm = {
  fullName: '',
  dateOfBirth: '2005-10-22',
  sex: 'male',
  heightCm: '170',
  weightKg: '70',
  heightFeet: '5',
  heightInches: '7',
  weightLb: '154',
  countryCode: 'PK',
  city: 'Lahore',
  language: 'en',
  units: 'metric',
};

const STEP_BADGES = [
  'PROFILE & REGION',
  'FITNESS GOAL',
  'FOOD & DIET',
  'MEAL BUDGET',
  'YOUR BLUEPRINT',
];

const parseDobDate = (dobString: string): Date => {
  const parts = dobString.split('-').map(Number);
  if (parts.length === 3 && parts.every(n => !Number.isNaN(n))) {
    const candidate = new Date(parts[0], parts[1] - 1, parts[2]);
    if (!Number.isNaN(candidate.getTime())) {
      return candidate;
    }
  }
  return new Date(1995, 0, 1);
};

const formatLocalDate = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export default function OnboardingScreen() {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const session = useAppSelector(state => state.auth.session);
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [showDobPicker, setShowDobPicker] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [personal, setPersonal] = useState<PersonalForm>(initialPersonal);
  const [goalType, setGoalType] = useState<GoalType>('loss');
  const [targetWeight, setTargetWeight] = useState('65');
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>('moderate');
  const [goalMode, setGoalMode] = useState<GoalMode>('standard');
  const [overweightGainConfirmed, setOverweightGainConfirmed] = useState(false);
  const [dietType, setDietType] = useState<DietType>('non_vegetarian');
  const [allergies, setAllergies] = useState<string[]>([]);
  const [excluded, setExcluded] = useState<string[]>([]);
  const [disliked, setDisliked] = useState<string[]>([]);
  const [preferred, setPreferred] = useState<string[]>([]);
  const [cooking, setCooking] = useState<string[]>([]);
  // Weekly-only budget: the plan is a 7-day plan, so the user enters
  // one weekly amount. The default (Rs 3,500/week) is above the
  // computed minimum for a typical adult target.
  const [budgetAmount, setBudgetAmount] = useState('3500');
  const [budgetFoods, setBudgetFoods] = useState<FoodItem[] | null>(null);
  const [budgetMinimumMessage, setBudgetMinimumMessage] = useState<string | null>(null);

  const totalSteps = 5;
  const currencyCode = CURRENCY_BY_COUNTRY[personal.countryCode];
  const isDark = Boolean(theme.dark);
  const surfaceBg = theme.colors.surface ?? (isDark ? '#18181B' : '#FFFFFF');
  const subtlePillBg = isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.04)';

  const canonicalHeight = useMemo(
    () =>
      personal.units === 'imperial'
        ? feetInchesToCm(Number(personal.heightFeet) || 0, Number(personal.heightInches) || 0)
        : Number(personal.heightCm),
    [personal],
  );
  const canonicalWeight = useMemo(
    () =>
      personal.units === 'imperial'
        ? lbToKg(Number(personal.weightLb) || 0)
        : Number(personal.weightKg),
    [personal],
  );
  // Target weight is typed in the unit the user sees (kg in metric, lb in
  // imperial). It used to be stored as kg whatever the user typed, so an
  // imperial user entering 143 lb ended up with a 143 kg target.
  const canonicalTargetWeightKg = useMemo(
    () => targetWeightToKg(Number(targetWeight) || 0, personal.units),
    [targetWeight, personal.units],
  );

  const updatePersonal = <K extends keyof PersonalForm>(key: K, value: PersonalForm[K]) => {
    setPersonal(current => ({ ...current, [key]: value }));
  };

  const handleDobChange = (event: DateTimePickerEvent, selectedDate?: Date) => {
    if (Platform.OS === 'android') {
      setShowDobPicker(false);
    }
    if (event.type === 'set' && selectedDate) {
      updatePersonal('dateOfBirth', formatLocalDate(selectedDate));
    }
  };

  const changeUnits = (units: UnitSystem) => {
    if (units === personal.units) {
      return;
    }
    if (units === 'imperial') {
      const cm = Number(personal.heightCm) || 170;
      const { feet, inches } = heightToFeetInches(cm);
      setPersonal(current => ({
        ...current,
        units,
        heightFeet: String(feet),
        heightInches: String(inches),
        weightLb: String(kgToLb(Number(current.weightKg) || 70)),
        // Keep the typed target weight the same physical weight.
      }));
      setTargetWeight(String(targetWeightDisplay(canonicalTargetWeightKg, 'imperial')));
    } else {
      setPersonal(current => ({
        ...current,
        units,
        heightCm: String(
          feetInchesToCm(Number(current.heightFeet) || 0, Number(current.heightInches) || 0),
        ),
        weightKg: String(lbToKg(Number(current.weightLb) || 0)),
      }));
      setTargetWeight(String(Math.round(canonicalTargetWeightKg * 10) / 10));
    }
  };

  const changeCountry = (countryCode: CountryCode) => {
    setPersonal(current => ({
      ...current,
      countryCode,
      city: CITIES[countryCode][0],
      language: current.language,
    }));
  };

  const changeLanguage = (language: Language) => {
    updatePersonal('language', language);
    dispatch(setLanguage(language));
    i18n.changeLanguage(language).catch(() => undefined);
  };

  const validatePersonal = () => {
    const parsed = personalInfoSchema.safeParse({
      fullName: personal.fullName,
      dateOfBirth: personal.dateOfBirth,
      sex: personal.sex,
      heightCm: canonicalHeight,
      weightKg: canonicalWeight,
      countryCode: personal.countryCode,
      city: personal.city,
      language: personal.language,
      units: personal.units,
    });
    if (parsed.success) {
      return {};
    }
    const next: Record<string, string> = {};
    parsed.error.issues.forEach(issue => {
      const key = String(issue.path[0] ?? 'form');
      if (!next[key]) {
        next[key] = issue.message;
      }
    });
    return next;
  };

  const validateGoal = () => {
    const parsed = goalSchema.safeParse({
      goalType,
      targetWeightKg: canonicalTargetWeightKg,
      activityLevel,
      heightCm: canonicalHeight,
      weightKg: canonicalWeight,
    });
    const next: Record<string, string> = {};
    if (!parsed.success) {
      parsed.error.issues.forEach(issue => {
        const key = String(issue.path[0] ?? 'form');
        if (!next[key]) {
          next[key] = issue.message;
        }
      });
    }
    const safety = validateGoalSafety({
      weightKg: canonicalWeight,
      heightCm: canonicalHeight,
      goal: goalType,
      targetWeightKg: canonicalTargetWeightKg,
      goalMode,
      confirmedOverweightGain: overweightGainConfirmed,
    });
    if (safety.underweightWeightLossBlocked) {
      next.goalType = UNDERWEIGHT_WEIGHT_LOSS_MESSAGE;
    }
    if (safety.overweightWeightGainWarning && !overweightGainConfirmed) {
      next.form = OVERWEIGHT_WEIGHT_GAIN_MESSAGE;
    }
    if (goalType === 'gain' && !(canonicalTargetWeightKg > canonicalWeight)) {
      next.targetWeightKg = TARGET_WEIGHT_GAIN_MESSAGE;
    }
    if (goalType === 'loss' && !(canonicalTargetWeightKg < canonicalWeight)) {
      next.targetWeightKg = TARGET_WEIGHT_LOSS_MESSAGE;
    }
    return next;
  };

  const validatePreferences = (): Record<string, string> => {
    const parsed = preferencesSchema.safeParse({
      dietType,
      allergies,
      excludedIngredients: excluded,
      dislikedFoods: disliked,
      preferredFoods: preferred,
      cookingConstraints: cooking,
      mealSchedule: ['breakfast', 'lunch', 'dinner', 'snack'],
    });
    return parsed.success
      ? {}
      : { form: parsed.error.issues[0]?.message ?? 'errors.unknown' };
  };

  // Catalogue used for the minimum-budget check: live prices when
  // Supabase is configured, otherwise the seed catalogue. Filtered by
  // the user's diet/allergy/dislike settings, like the planner.
  // (A plain function, not a hook: it is only called from validation,
  // after every memo below has been initialised.)
  const getBudgetCatalogue = () => {
    const catalogue = budgetFoods ?? getSeedFoods('PK', personal.city);
    return catalogue.filter(food => isFoodAllowed(food, preferences));
  };

  const validateBudget = () => {
    const parsed = budgetSchema.safeParse({
      budgetPeriod: 'weekly',
      amount: budgetAmount,
      currencyCode,
      countryCode: personal.countryCode,
      city: personal.city,
    });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      parsed.error.issues.forEach(issue => {
        const key = String(issue.path[0] ?? 'form');
        if (!next[key]) {
          next[key] = issue.message;
        }
      });
      return next;
    }
    // Minimum check, before the user can continue: a weekly amount
    // below the cheapest realistic weekly cost (computed from current
    // prices and the user's calorie/protein targets) is blocked, and
    // missing prices block too instead of letting a low budget through.
    const check = checkWeeklyBudget({
      amount: Number(budgetAmount) || 0,
      foods: getBudgetCatalogue(),
      targets,
    });
    if (check.pricesUnavailable) {
      setBudgetMinimumMessage(t('budget.pricesUnavailable'));
      return { amount: 'pricesUnavailable' };
    }
    if (!check.ok && check.minimum !== null) {
      setBudgetMinimumMessage(
        t('budget.belowMinimum', { amount: formatMoney(check.minimum, currencyCode) }),
      );
      return { amount: 'belowMinimum' };
    }
    setBudgetMinimumMessage(null);
    return {};
  };

  const next = () => {
    if (step === 1) {
      const safety = validateGoalSafety({
        weightKg: canonicalWeight,
        heightCm: canonicalHeight,
        goal: goalType,
        targetWeightKg: canonicalTargetWeightKg,
        goalMode,
        confirmedOverweightGain: overweightGainConfirmed,
      });
      if (safety.requiresConfirmation && !overweightGainConfirmed) {
        Alert.alert('Goal safety', OVERWEIGHT_WEIGHT_GAIN_MESSAGE, [
          {
            text: SWITCH_TO_WEIGHT_LOSS,
            onPress: () => {
              setGoalType('loss');
              setTargetWeight(
                String(targetWeightDisplay(Math.round(canonicalWeight * 0.92), personal.units)),
              );
              setGoalMode('standard');
              setOverweightGainConfirmed(false);
            },
          },
          {
            text: CONTINUE_WITH_LEAN_GAIN,
            onPress: () => {
              setOverweightGainConfirmed(true);
              setGoalMode(safety.goalMode);
              setStep(current => Math.min(totalSteps - 1, current + 1));
            },
          },
        ]);
        return;
      }
    }
    const validation =
      step === 0
        ? validatePersonal()
        : step === 1
          ? validateGoal()
          : step === 2
            ? validatePreferences()
            : step === 3
              ? validateBudget()
              : {};
    setErrors(validation);
    if (Object.keys(validation).length > 0) {
      return;
    }
    setStep(current => Math.min(totalSteps - 1, current + 1));
  };

  const back = () => {
    setErrors({});
    setStep(current => Math.max(0, current - 1));
  };

  const profile: Profile = useMemo(
    () => ({
      id: session?.user.id ?? 'demo-user',
      fullName: personal.fullName.trim(),
      dateOfBirth: personal.dateOfBirth,
      sex: personal.sex,
      heightCm: canonicalHeight,
      weightKg: canonicalWeight,
      countryCode: personal.countryCode,
      city: personal.city,
      language: personal.language,
      units: personal.units,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }),
    [session, personal, canonicalHeight, canonicalWeight],
  );

  const goal: UserGoal = useMemo(
    () => ({
      goalType,
      targetWeightKg:
        goalType === 'maintain' ? canonicalWeight : canonicalTargetWeightKg || canonicalWeight,
      activityLevel,
      targetDate: null,
      goalMode,
      bmi: bmi(canonicalWeight, canonicalHeight),
    }),
    [goalType, canonicalTargetWeightKg, activityLevel, canonicalWeight, goalMode, canonicalHeight],
  );

  const preferences: UserPreferences = useMemo(
    () => ({
      dietType,
      allergies,
      excludedIngredients: excluded,
      dislikedFoods: disliked,
      preferredFoods: preferred,
      cookingConstraints: cooking,
      mealSchedule: ['breakfast', 'lunch', 'dinner', 'snack'],
    }),
    [dietType, allergies, excluded, disliked, preferred, cooking],
  );

  const budget: UserBudget = useMemo(
    () => ({
      budgetPeriod: 'weekly' as const,
      amount: Number(budgetAmount) || 0,
      currencyCode,
      countryCode: personal.countryCode,
      city: personal.city,
    }),
    [budgetAmount, currencyCode, personal.countryCode, personal.city],
  );

  const targets = useMemo(() => calculateDailyTargets(profile, goal), [profile, goal]);

  // Minimum weekly budget shown under the amount field, from current
  // prices and the user's targets. Null when prices are unavailable.
  const budgetCatalogue = useMemo(() => {
    const catalogue = budgetFoods ?? getSeedFoods('PK', personal.city);
    return catalogue.filter(food => isFoodAllowed(food, preferences));
  }, [budgetFoods, personal.city, preferences]);
  const budgetMinimum = useMemo(() => {
    const { minimum, pricesUnavailable } = minimumWeeklyBudget({ foods: budgetCatalogue, targets });
    return pricesUnavailable ? null : minimum;
  }, [budgetCatalogue, targets]);
  const calorieInfo = useMemo(() => safeCalorieTarget({ profile, goal }), [profile, goal]);

  const finish = async () => {
    if (!session) {
      Alert.alert(t('common.error'), t('errors.unknown'));
      return;
    }
    setSaving(true);
    try {
      await dispatch(saveProfileData({ userId: session.user.id, profile })).unwrap();
      try {
        await dispatch(addWeight({ userId: session.user.id, weightKg: profile.weightKg })).unwrap();
      } catch {
        // Seeding the first weight entry is best-effort; the first login backfills it instead.
      }
      await dispatch(saveGoalData({ userId: session.user.id, goal })).unwrap();
      await dispatch(savePreferencesData({ userId: session.user.id, preferences })).unwrap();
      await dispatch(saveBudgetData({ userId: session.user.id, budget })).unwrap();
      dispatch(setUnits(personal.units));
      const foods = await fetchFoods(profile);
      dispatch(setFoods(foods));
      await dispatch(
        createPlan({
          userId: session.user.id,
          profile,
          goal,
          preferences,
          budget,
          targets,
          foods,
        }),
      ).unwrap();
    } catch {
      Alert.alert(t('common.error'), t('errors.unknown'));
    } finally {
      setSaving(false);
    }
  };

  const errorText = (key: string) =>
    errors[key] ? t(`errors.${errors[key]}`, { defaultValue: errors[key] }) : undefined;

  const age = calculateAge(personal.dateOfBirth);
  const bmiValue = bmi(canonicalWeight, canonicalHeight);
  // Only force the goal away from weight loss when the measurements are
  // actually valid and underweight. With a missing/invalid height the BMI
  // is 0, which used to silently flip every new user to Maintain.
  useEffect(() => {
    if (step !== 3) {
      return;
    }
    let cancelled = false;
    fetchFoods(profile)
      .then(foods => {
        if (!cancelled) {
          setBudgetFoods(foods);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setBudgetFoods(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [step, profile]);

  const measurementsValid =
    Number.isFinite(canonicalHeight) &&
    Number.isFinite(canonicalWeight) &&
    canonicalHeight >= 120 &&
    canonicalHeight <= 230 &&
    canonicalWeight >= 30 &&
    canonicalWeight <= 250;
  const unsafeWeightLoss = measurementsValid && isUnderweightBmi(bmiValue);
  useEffect(() => {
    if (unsafeWeightLoss && goalType === 'loss') {
      setGoalType('maintain');
      setTargetWeight(String(targetWeightDisplay(Math.round(canonicalWeight), personal.units)));
    }
  }, [unsafeWeightLoss, goalType, canonicalWeight, personal.units]);

  return (
    <Screen scroll keyboard>
      {/* Top Progress Header */}
      <View
        style={[
          styles.top,
          {
            backgroundColor: surfaceBg,
            borderColor: theme.colors.border,
          },
        ]}
      >
        <View style={styles.brandRow}>
          {step === 0 ? (
            <Pressable
              onPress={() => dispatch(logout())}
              style={[styles.backIcon, { backgroundColor: subtlePillBg }]}
              hitSlop={8}
            >
              <Ionicons name="arrow-back" size={20} color={theme.colors.text} />
            </Pressable>
          ) : null}
          <View style={[styles.brandIcon, { backgroundColor: theme.colors.primarySoft }]}>
            <Ionicons name="leaf" size={18} color={theme.colors.primary} />
          </View>
          <Text style={[styles.brand, { color: theme.colors.text }]}>{t('app.name')}</Text>
          <View style={[styles.stepPill, { backgroundColor: subtlePillBg }]}>
            <Text style={[styles.step, { color: theme.colors.textMuted }]}>
              {t('onboarding.step', { current: step + 1, total: totalSteps })}
            </Text>
          </View>
        </View>
        <ProgressBar value={step + 1} max={totalSteps} height={6} />
      </View>

      {/* Step Context Badge */}
      <View style={styles.badgeRow}>
        <View
          style={[
            styles.stepBadge,
            {
              backgroundColor: theme.colors.primarySoft,
              borderColor: `${theme.colors.primary}35`,
            },
          ]}
        >
          <Text style={[styles.stepBadgeText, { color: theme.colors.primary }]}>
            {STEP_BADGES[step]}
          </Text>
        </View>
      </View>

      {step === 0 ? (
        <View style={styles.section}>
          <Text style={[styles.title, { color: theme.colors.text }]}>{t('onboarding.personalTitle')}</Text>
          <Text style={[styles.body, { color: theme.colors.textMuted }]}>{t('onboarding.personalBody')}</Text>
          <Input
            label={t('onboarding.name')}
            icon="person-outline"
            value={personal.fullName}
            onChangeText={v => updatePersonal('fullName', v)}
            error={errorText('fullName')}
          />

          {/* Responsive Date of Birth Calendar Picker */}
          <View style={styles.dobBlock}>
            <Text style={[styles.fieldLabel, { color: theme.colors.textMuted }]}>
              {t('onboarding.dateOfBirth')}
            </Text>
            <Pressable
              onPress={() => setShowDobPicker(true)}
              style={({ pressed }) => [
                styles.dobField,
                {
                  backgroundColor: surfaceBg,
                  borderColor: errorText('dateOfBirth')
                    ? theme.colors.danger
                    : showDobPicker
                      ? theme.colors.primary
                      : theme.colors.border,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <Ionicons
                name="calendar-outline"
                size={20}
                color={theme.colors.primary}
              />
              <Text
                style={[
                  styles.dobValue,
                  {
                    color: personal.dateOfBirth
                      ? theme.colors.text
                      : theme.colors.textMuted,
                  },
                ]}
              >
                {personal.dateOfBirth || 'YYYY-MM-DD'}
              </Text>
              {age > 0 ? (
                <View style={[styles.ageBadge, { backgroundColor: theme.colors.primarySoft }]}>
                  <Text style={[styles.ageBadgeText, { color: theme.colors.primary }]}>
                    {`${age} ${t('common.years')}`}
                  </Text>
                </View>
              ) : null}
              <Ionicons
                name="chevron-down"
                size={18}
                color={theme.colors.textMuted}
              />
            </Pressable>
            {errorText('dateOfBirth') ? (
              <Text style={[styles.formError, { color: theme.colors.danger }]}>
                {errorText('dateOfBirth')}
              </Text>
            ) : null}

            {showDobPicker ? (
              <DateTimePicker
                value={parseDobDate(personal.dateOfBirth)}
                mode="date"
                display={Platform.OS === 'ios' ? 'spinner' : 'calendar'}
                maximumDate={new Date()}
                minimumDate={new Date(1920, 0, 1)}
                onChange={handleDobChange}
              />
            ) : null}
          </View>

          <SelectField
            label={t('onboarding.sex')}
            value={personal.sex}
            options={SEX_OPTIONS.map(o => ({ value: o.value, label: t(o.labelKey) }))}
            onChange={value => updatePersonal('sex', value as Sex)}
            error={errorText('sex')}
          />
          <Text style={[styles.fieldLabel, { color: theme.colors.textMuted }]}>{t('onboarding.units')}</Text>
          <View style={styles.chipRow}>
            {(['metric', 'imperial'] as UnitSystem[]).map(unit => (
              <Chip
                key={unit}
                label={t(`units.${unit}`)}
                selected={personal.units === unit}
                onPress={() => changeUnits(unit)}
              />
            ))}
          </View>
          {personal.units === 'metric' ? (
            <>
              <Input
                label={`${t('onboarding.height')} (cm)`}
                keyboardType="decimal-pad"
                value={personal.heightCm}
                onChangeText={v => updatePersonal('heightCm', v)}
                error={errorText('heightCm')}
              />
              <Input
                label={`${t('onboarding.weight')} (kg)`}
                keyboardType="decimal-pad"
                value={personal.weightKg}
                onChangeText={v => updatePersonal('weightKg', v)}
                error={errorText('weightKg')}
              />
            </>
          ) : (
            <View style={styles.row}>
              <View style={styles.flex}>
                <Input
                  label={`${t('onboarding.height')} (ft)`}
                  keyboardType="decimal-pad"
                  value={personal.heightFeet}
                  onChangeText={v => updatePersonal('heightFeet', v)}
                  error={errorText('heightCm')}
                />
              </View>
              <View style={styles.gap} />
              <View style={styles.flex}>
                <Input
                  label="(in)"
                  keyboardType="decimal-pad"
                  value={personal.heightInches}
                  onChangeText={v => updatePersonal('heightInches', v)}
                />
              </View>
              <View style={styles.gap} />
              <View style={styles.flex}>
                <Input
                  label={`${t('onboarding.weight')} (lb)`}
                  keyboardType="decimal-pad"
                  value={personal.weightLb}
                  onChangeText={v => updatePersonal('weightLb', v)}
                  error={errorText('weightKg')}
                />
              </View>
            </View>
          )}
          <SelectField
            label={t('onboarding.country')}
            value={personal.countryCode}
            options={[
              { value: 'PK', label: 'Pakistan' },
            ]}
            onChange={value => changeCountry(value as CountryCode)}
          />
          <SelectField
            label={t('onboarding.city')}
            value={personal.city}
            options={CITIES[personal.countryCode].map(city => ({ value: city, label: city }))}
            onChange={value => updatePersonal('city', value)}
            error={errorText('city')}
          />
          <SelectField
            label={t('onboarding.language')}
            value={personal.language}
            options={LANGUAGES.map(l => ({ value: l.value, label: l.label }))}
            onChange={value => changeLanguage(value as Language)}
          />
          <View style={[styles.metricStrip, { backgroundColor: subtlePillBg, borderColor: theme.colors.border }]}>
            <Ionicons name="fitness-outline" size={16} color={theme.colors.primary} />
            <Text style={[styles.helper, { color: theme.colors.textMuted }]}>
              {formatHeight(canonicalHeight, personal.units)} · {formatWeight(canonicalWeight, personal.units)}
            </Text>
          </View>
        </View>
      ) : null}

      {step === 1 ? (
        <View style={styles.section}>
          <Text style={[styles.title, { color: theme.colors.text }]}>{t('onboarding.goalTitle')}</Text>
          <Text style={[styles.body, { color: theme.colors.textMuted }]}>{t('onboarding.goalBody')}</Text>
          <View style={styles.goalRow}>
            {GOAL_OPTIONS.map(option => {
              const active = goalType === option.value;
              return (
                <Pressable
                  key={option.value}
                  onPress={() => {
                    if (option.value === 'loss' && unsafeWeightLoss) {
                      return;
                    }
                    setGoalType(option.value);
                    setOverweightGainConfirmed(false);
                    setGoalMode('standard');
                    if (option.value === 'loss') {
                      setTargetWeight(
                        String(targetWeightDisplay(Math.round(canonicalWeight * 0.92), personal.units)),
                      );
                    } else if (option.value === 'gain') {
                      setTargetWeight(
                        String(targetWeightDisplay(Math.round(canonicalWeight * 1.08), personal.units)),
                      );
                    } else {
                      setTargetWeight(
                        String(targetWeightDisplay(Math.round(canonicalWeight), personal.units)),
                      );
                    }
                  }}
                  style={[
                    styles.goalCard,
                    {
                      backgroundColor: active ? theme.colors.primarySoft : surfaceBg,
                      borderColor: active ? theme.colors.primary : theme.colors.border,
                      opacity: option.value === 'loss' && unsafeWeightLoss ? 0.4 : 1,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.goalIconWrap,
                      {
                        backgroundColor: active
                          ? `${theme.colors.primary}22`
                          : subtlePillBg,
                      },
                    ]}
                  >
                    <Ionicons
                      name={option.icon}
                      size={20}
                      color={active ? theme.colors.primary : theme.colors.textMuted}
                    />
                  </View>
                  <Text
                    style={[
                      styles.goalLabel,
                      { color: active ? theme.colors.primary : theme.colors.text },
                    ]}
                  >
                    {t(option.labelKey)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {unsafeWeightLoss ? (
            <View style={[styles.warningBox, { backgroundColor: theme.colors.warningSoft, borderColor: theme.colors.warning }]}>
              <Text style={[styles.warningText, { color: theme.colors.warning }]}>
                {t('onboarding.unsafeWeightLoss', { bmi: bmiValue.toFixed(1) })}
              </Text>
            </View>
          ) : null}
          <Input
            label={`${t('onboarding.targetWeight')} (${targetWeightUnitLabel(personal.units)})`}
            keyboardType="decimal-pad"
            value={targetWeight}
            onChangeText={setTargetWeight}
            error={errorText('targetWeightKg')}
          />
          <SelectField
            label={t('onboarding.activity')}
            value={activityLevel}
            options={ACTIVITY_OPTIONS.map(o => ({ value: o.value, label: t(o.labelKey) }))}
            onChange={value => setActivityLevel(value as ActivityLevel)}
            error={errorText('activityLevel')}
          />
        </View>
      ) : null}

      {step === 2 ? (
        <View style={styles.section}>
          <Text style={[styles.title, { color: theme.colors.text }]}>{t('onboarding.preferencesTitle')}</Text>
          <Text style={[styles.body, { color: theme.colors.textMuted }]}>{t('onboarding.preferencesBody')}</Text>
          <SelectField
            label={t('onboarding.dietType')}
            value={dietType}
            options={DIET_OPTIONS.map(o => ({ value: o.value, label: t(o.labelKey) }))}
            onChange={value => setDietType(value as DietType)}
          />
          <MultiSelectChips
            label={t('onboarding.allergies')}
            selected={allergies}
            options={ALLERGY_OPTIONS.map(value => ({ value, label: titleCase(value) }))}
            onChange={setAllergies}
          />
          <TagInput
            label={t('onboarding.excluded')}
            values={excluded}
            onChange={setExcluded}
            placeholder="e.g. onion"
          />
          <TagInput
            label={t('onboarding.disliked')}
            values={disliked}
            onChange={setDisliked}
            placeholder="e.g. bitter gourd"
          />
          <TagInput
            label={t('onboarding.preferred')}
            values={preferred}
            onChange={setPreferred}
            placeholder="e.g. daal"
          />
          <MultiSelectChips
            label={t('onboarding.cooking')}
            selected={cooking}
            options={COOKING_CONSTRAINTS.map(value => ({ value, label: titleCase(value) }))}
            onChange={setCooking}
          />
          {errorText('form') ? (
            <Text style={[styles.formError, { color: theme.colors.danger }]}>{errorText('form')}</Text>
          ) : null}
        </View>
      ) : null}

      {step === 3 ? (
        <View style={styles.section}>
          <Text style={[styles.title, { color: theme.colors.text }]}>{t('onboarding.budgetTitle')}</Text>
          <Text style={[styles.body, { color: theme.colors.textMuted }]}>{t('onboarding.budgetBody')}</Text>
          <Text style={[styles.fieldLabel, { color: theme.colors.textMuted }]}>
            {t('onboarding.weekly')} · {currencyCode}
          </Text>
          <Input
            label={`${t('onboarding.budgetAmount')} (${currencyCode})`}
            keyboardType="decimal-pad"
            value={budgetAmount}
            onChangeText={value => {
              setBudgetAmount(value);
              setBudgetMinimumMessage(null);
              setErrors(current => {
                const nextErrors = { ...current };
                delete nextErrors.amount;
                return nextErrors;
              });
            }}
            error={budgetMinimumMessage ?? errorText('amount')}
          />
          {budgetMinimum !== null ? (
            <Text style={[styles.helper, { color: theme.colors.textMuted }]}>
              {t('budget.belowMinimum', { amount: formatMoney(budgetMinimum, currencyCode) })}
            </Text>
          ) : null}
          <Card
            elevated
            style={StyleSheet.flatten([
              styles.summaryCard,
              { backgroundColor: surfaceBg, borderColor: theme.colors.border },
            ])}
          >       
               <Ionicons name="information-circle-outline" size={18} color={theme.colors.info} />
            <Text style={[styles.budgetText, { color: theme.colors.textMuted }]}>
              {t('budget.staleWarning')}
            </Text>
          </Card>
        </View>
      ) : null}

      {step === 4 ? (
        <View style={styles.section}>
          <Text style={[styles.title, { color: theme.colors.text }]}>{t('onboarding.summaryTitle')}</Text>
          <Text style={[styles.body, { color: theme.colors.textMuted }]}>{t('onboarding.summaryBody')}</Text>
          <Card
            elevated
            style={StyleSheet.flatten([
              styles.summaryCard,
              { backgroundColor: surfaceBg, borderColor: theme.colors.border },
            ])}
          >       
               <View style={styles.summaryRow}>
              <Text style={[styles.summaryLabel, { color: theme.colors.textMuted }]}>{t('onboarding.bmi')}</Text>
              <Text style={[styles.summaryValue, { color: theme.colors.text }]}>
                {bmiValue.toFixed(1)}
              </Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={[styles.summaryLabel, { color: theme.colors.textMuted }]}>{t('onboarding.bmr')}</Text>
              <Text style={[styles.summaryValue, { color: theme.colors.text }]}>
                {calorieInfo.bmr} kcal
              </Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={[styles.summaryLabel, { color: theme.colors.textMuted }]}>{t('onboarding.tdee')}</Text>
              <Text style={[styles.summaryValue, { color: theme.colors.text }]}>
                {calorieInfo.tdee} kcal
              </Text>
            </View>
            <View style={[styles.divider, { backgroundColor: theme.colors.border }]} />
            <View style={styles.summaryRow}>
              <Text style={[styles.summaryLabel, { color: theme.colors.textMuted }]}>
                {t('onboarding.calorieTarget')}
              </Text>
              <Text style={[styles.summaryValueBig, { color: theme.colors.primary }]}>
                {targets.calories} kcal
              </Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={[styles.summaryLabel, { color: theme.colors.textMuted }]}>
                {t('onboarding.proteinTarget')}
              </Text>
              <Text style={[styles.summaryValue, { color: theme.colors.text }]}>
                {targets.protein} g
              </Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={[styles.summaryLabel, { color: theme.colors.textMuted }]}>
                {t('onboarding.waterTarget')}
              </Text>
              <Text style={[styles.summaryValue, { color: theme.colors.text }]}>
                {targets.waterMl} ml
              </Text>
            </View>
          </Card>
          {calorieInfo.note ? (
            <Text style={[styles.note, { color: theme.colors.warning }]}>{calorieInfo.note}</Text>
          ) : null}
          <Text style={[styles.disclaimer, { color: theme.colors.textMuted }]}>
            {t('onboarding.disclaimer')}
          </Text>
        </View>
      ) : null}

      <View style={styles.actions}>
        {step > 0 ? (
          <Button title={t('common.back')} variant="outline" onPress={back} style={styles.backButton} fullWidth={false} />
        ) : null}
        <View style={styles.flex}>
          <Button
            title={step === totalSteps - 1 ? t('onboarding.finish') : t('common.continue')}
            iconRight={step === totalSteps - 1 ? 'sparkles-outline' : 'arrow-forward'}
            loading={saving}
            onPress={step === totalSteps - 1 ? finish : next}
          />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: {
    paddingTop: verticalScale(12),
    paddingBottom: verticalScale(12),
    paddingHorizontal: scale(12),
    borderRadius: scale(18),
    borderWidth: 1,
    marginTop: verticalScale(8),
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: verticalScale(10),
  },
  backIcon: {
    width: scale(34),
    height: scale(34),
    borderRadius: scale(11),
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: scale(8),
  },
  brandIcon: {
    width: scale(34),
    height: scale(34),
    borderRadius: scale(11),
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: scale(8),
  },
  brand: {
    fontSize: moderateScale(16),
    fontWeight: '800',
    flex: 1,
  },
  stepPill: {
    paddingHorizontal: scale(10),
    paddingVertical: verticalScale(4),
    borderRadius: scale(12),
  },
  step: {
    fontSize: moderateScale(11.5),
    fontWeight: '700',
  },
  badgeRow: {
    marginTop: verticalScale(14),
    alignItems: 'flex-start',
  },
  stepBadge: {
    paddingHorizontal: scale(10),
    paddingVertical: verticalScale(4),
    borderRadius: scale(10),
    borderWidth: 1,
  },
  stepBadgeText: {
    fontSize: moderateScale(10.5),
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  section: {
    paddingTop: verticalScale(10),
  },
  title: {
    fontSize: moderateScale(24),
    lineHeight: moderateScale(30),
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  body: {
    fontSize: moderateScale(13.5),
    lineHeight: moderateScale(19),
    marginTop: verticalScale(6),
    marginBottom: verticalScale(18),
  },
  fieldLabel: {
    fontSize: moderateScale(13),
    fontWeight: '600',
    marginBottom: verticalScale(6),
  },
  dobBlock: {
    marginBottom: verticalScale(12),
  },
  dobField: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: verticalScale(48),
    paddingHorizontal: scale(12),
    paddingVertical: verticalScale(10),
    borderRadius: scale(14),
    borderWidth: 1.5,
    gap: scale(10),
  },
  dobValue: {
    flex: 1,
    fontSize: moderateScale(14),
    fontWeight: '600',
  },
  ageBadge: {
    paddingHorizontal: scale(8),
    paddingVertical: verticalScale(3),
    borderRadius: scale(10),
  },
  ageBadgeText: {
    fontSize: moderateScale(11.5),
    fontWeight: '700',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: scale(8),
    marginBottom: verticalScale(10),
  },
  row: {
    flexDirection: 'row',
  },
  flex: {
    flex: 1,
  },
  gap: {
    width: scale(8),
  },
  metricStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: scale(8),
    paddingHorizontal: scale(12),
    paddingVertical: verticalScale(9),
    borderRadius: scale(12),
    borderWidth: 1,
    marginTop: verticalScale(6),
  },
  helper: {
    fontSize: moderateScale(12),
    fontWeight: '600',
  },
  goalRow: {
    flexDirection: 'row',
    gap: scale(8),
    marginBottom: verticalScale(16),
  },
  goalCard: {
    flex: 1,
    borderWidth: 1.5,
    borderRadius: scale(16),
    paddingVertical: verticalScale(14),
    paddingHorizontal: scale(6),
    alignItems: 'center',
  },
  goalIconWrap: {
    width: scale(38),
    height: scale(38),
    borderRadius: scale(12),
    alignItems: 'center',
    justifyContent: 'center',
  },
  goalLabel: {
    fontSize: moderateScale(11.5),
    fontWeight: '700',
    marginTop: verticalScale(8),
    textAlign: 'center',
  },
  formError: {
    fontSize: moderateScale(12),
    marginTop: verticalScale(6),
    fontWeight: '600',
  },
  warningBox: {
    borderWidth: 1,
    borderRadius: moderateScale(12),
    padding: moderateScale(12),
    marginBottom: verticalScale(12),
  },
  warningText: {
    fontSize: moderateScale(12),
    fontWeight: '600',
    lineHeight: moderateScale(17),
  },
  budgetInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: verticalScale(12),
    borderWidth: 1,
    borderRadius: scale(16),
  },
  budgetText: {
    flex: 1,
    fontSize: moderateScale(11.5),
    lineHeight: moderateScale(16),
    marginLeft: scale(8),
  },
  summaryCard: {
    marginTop: verticalScale(6),
    borderWidth: 1,
    borderRadius: scale(20),
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: verticalScale(6),
  },
  summaryLabel: {
    fontSize: moderateScale(13),
    fontWeight: '600',
  },
  summaryValue: {
    fontSize: moderateScale(14),
    fontWeight: '700',
  },
  summaryValueBig: {
    fontSize: moderateScale(19),
    fontWeight: '800',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: verticalScale(8),
  },
  note: {
    fontSize: moderateScale(11.5),
    lineHeight: moderateScale(16),
    marginTop: verticalScale(10),
    fontWeight: '600',
  },
  disclaimer: {
    fontSize: moderateScale(10.5),
    lineHeight: moderateScale(15),
    marginTop: verticalScale(14),
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: verticalScale(24),
    paddingBottom: verticalScale(12),
  },
  backButton: {
    marginRight: scale(10),
  },
});