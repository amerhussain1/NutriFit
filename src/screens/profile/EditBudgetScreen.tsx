import React, { useMemo, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import Screen from '../../components/common/Screen';
import ScreenHeader from '../../components/common/ScreenHeader';
import Input from '../../components/common/Input';
import Button from '../../components/common/Button';
import EmptyState from '../../components/common/EmptyState';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { saveBudgetData } from '../../store/slices/dataSlice';
import { budgetSchema } from '../../utils/validation';
import { checkWeeklyBudget, minimumWeeklyBudget } from '../../utils/budget';
import { getSeedFoods } from '../../constants/foodSeed';
import { isFoodAllowed } from '../../utils/plan';
import { calculateDailyTargets } from '../../utils/nutrition';
import { formatMoney } from '../../utils/format';
import { useAppTheme } from '../../theme';
import type { CurrencyCode } from '../../types';
import type { RootStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'EditBudget'>;

export default function EditBudgetScreen({ navigation }: Props) {
  const { t } = useTranslation();
  const theme = useAppTheme();
  const dispatch = useAppDispatch();
  const { budget, profile, goal, preferences, foods } = useAppSelector(state => state.data);
  const session = useAppSelector(state => state.auth.session);
  const userId = session?.user.id ?? 'demo-user';
  // Weekly-only budget: the plan is a 7-day plan, so the user enters
  // one weekly amount. A stored daily/monthly amount from an older
  // version is converted (daily x7, monthly x7/30) so the user keeps
  // the same spending power instead of a suddenly tiny weekly budget.
  const initialAmount = useMemo(() => {
    if (!budget) {
      return '3500';
    }
    if (budget.budgetPeriod === 'weekly') {
      return String(budget.amount);
    }
    const weekly =
      (budget.budgetPeriod as string) === 'monthly'
        ? (budget.amount * 7) / 30
        : budget.amount * 7;
    return String(Math.round(weekly));
  }, [budget]);
  const [amount, setAmount] = useState(initialAmount);
  const [error, setError] = useState<string | null>(null);
  const [minimumMessage, setMinimumMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const targets = useMemo(
    () => (profile && goal ? calculateDailyTargets(profile, goal) : null),
    [profile, goal],
  );

  const budgetMinimum = useMemo(() => {
    if (!profile || !preferences || !targets) {
      return null;
    }
    const catalogue = (foods.length > 0 ? foods : getSeedFoods('PK', profile.city)).filter(food =>
      isFoodAllowed(food, preferences),
    );
    const { minimum, pricesUnavailable } = minimumWeeklyBudget({ foods: catalogue, targets });
    return pricesUnavailable ? null : minimum;
  }, [profile, preferences, targets, foods]);

  if (!profile) {
    return (
      <Screen>
        <ScreenHeader title={t('profile.editBudget')} onBack={() => navigation.goBack()} />
        <EmptyState icon="wallet-outline" title={t('common.notAvailable')} />
      </Screen>
    );
  }

  const currencyCode: CurrencyCode = budget?.currencyCode ?? 'PKR';

  const save = async () => {
    const parsed = budgetSchema.safeParse({
      budgetPeriod: 'weekly',
      amount,
      currencyCode,
      countryCode: profile.countryCode,
      city: profile.city,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'errors.invalidNumber');
      return;
    }
    // Minimum check, before saving: a weekly amount below the cheapest
    // realistic weekly cost (computed from current prices and the
    // user's targets) is blocked, and missing prices block too.
    if (targets && preferences) {
      const catalogue = (foods.length > 0 ? foods : getSeedFoods('PK', profile.city)).filter(food =>
        isFoodAllowed(food, preferences),
      );
      const check = checkWeeklyBudget({
        amount: parsed.data.amount,
        foods: catalogue,
        targets,
      });
      if (check.pricesUnavailable) {
        setMinimumMessage(t('budget.pricesUnavailable'));
        setError('pricesUnavailable');
        return;
      }
      if (!check.ok && check.minimum !== null) {
        setMinimumMessage(
          t('budget.belowMinimum', { amount: formatMoney(check.minimum, currencyCode) }),
        );
        setError('belowMinimum');
        return;
      }
    }
    setError(null);
    setMinimumMessage(null);
    setSaving(true);
    try {
      await dispatch(
        saveBudgetData({
          userId,
          budget: {
            budgetPeriod: 'weekly',
            amount: parsed.data.amount,
            currencyCode,
            countryCode: profile.countryCode,
            city: profile.city,
          },
        }),
      ).unwrap();
      navigation.goBack();
    } catch {
      Alert.alert(t('common.error'), t('errors.unknown'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen scroll keyboard>
      <ScreenHeader title={t('profile.editBudget')} subtitle={t('onboarding.budgetBody')} onBack={() => navigation.goBack()} />
      <Text style={[styles.weeklyLabel, { color: theme.colors.textMuted }]}>
        {t('onboarding.weekly')} · {currencyCode}
      </Text>
      <Input
        label={`${t('onboarding.budgetAmount')} (${currencyCode})`}
        keyboardType="decimal-pad"
        value={amount}
        onChangeText={value => {
          setAmount(value);
          setMinimumMessage(null);
          setError(null);
        }}
        error={minimumMessage ?? (error ? t(`errors.${error}`, { defaultValue: error }) : undefined)}
      />
      {budgetMinimum !== null ? (
        <Text style={[styles.helper, { color: theme.colors.textMuted }]}>
          {t('budget.belowMinimum', { amount: formatMoney(budgetMinimum, currencyCode) })}
        </Text>
      ) : null}
      <Button title={t('common.save')} loading={saving} onPress={save} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  weeklyLabel: { fontSize: 13, fontWeight: '600', marginBottom: 6 },
  helper: { fontSize: 12, lineHeight: 17, marginBottom: 12, fontWeight: '600' },
});
