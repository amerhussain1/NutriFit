import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { useTranslation } from 'react-i18next';
import Screen from '../../components/common/Screen';
import ScreenHeader from '../../components/common/ScreenHeader';
import Card from '../../components/common/Card';
import StatTile from '../../components/common/StatTile';
import Button from '../../components/common/Button';
import Input from '../../components/common/Input';
import EmptyState from '../../components/common/EmptyState';
import ErrorBanner from '../../components/common/ErrorBanner';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { reloadFoods, updateFoodPrice } from '../../store/slices/dataSlice';
import { logout } from '../../store/slices/authSlice';
import { isPriceStale, pakistanAveragePrice } from '../../utils/budget';
import { formatMoney } from '../../utils/format';
import { useAppTheme } from '../../theme';
import type { Profile } from '../../types';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../navigation/types';

const LAHORE_PROFILE = {
  countryCode: 'PK',
  city: 'Lahore',
  language: 'en',
  units: 'metric',
} as Profile;

export default function AdminScreen() {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { foods, profile, isAdmin, busy, error } = useAppSelector(state => state.data);
  const session = useAppSelector(state => state.auth.session);
  const userId = session?.user.id ?? 'demo-user';
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [saved, setSaved] = useState<string | null>(null);

  // Prices are edited for Lahore, the main city. Load the catalogue
  // priced for Lahore when the dashboard opens.
  useEffect(() => {
    if (isAdmin) {
      dispatch(reloadFoods({ userId, profile: LAHORE_PROFILE }));
    }
  }, [dispatch, isAdmin, userId]);

  const stats = useMemo(() => {
    const verified = foods.filter(food => food.verified).length;
    const withPrice = foods.filter(food => food.pricePerKg > 0).length;
    const stale = foods.filter(food => isPriceStale(food)).length;
    return { verified, withPrice, stale };
  }, [foods]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = foods.slice().sort((a, b) => a.nameEn.localeCompare(b.nameEn));
    return needle
      ? list.filter(food => `${food.nameEn} ${food.nameRomanUr ?? ''} ${food.category}`.toLowerCase().includes(needle))
      : list;
  }, [foods, query]);

  if (!isAdmin) {
    return (
      <Screen scroll>
        <ScreenHeader title={t('admin.title')} subtitle={t('admin.note')} />
        <Card>
          <EmptyState icon="shield-outline" title={t('admin.notAuthorized')} body={t('admin.note')} />
        </Card>
      </Screen>
    );
  }

  const startEdit = (foodId: string, currentPrice: number) => {
    setEditingId(foodId);
    setDraft(String(currentPrice));
    setSaved(null);
  };

  const savePrice = async (foodId: string) => {
    const value = Number(draft);
    if (!Number.isFinite(value) || value <= 0) {
      return;
    }
    try {
      await dispatch(
        updateFoodPrice({ userId, foodItemId: foodId, pricePerKg: value, profile: LAHORE_PROFILE }),
      ).unwrap();
      setSaved(t('admin.priceSaved'));
      setEditingId(null);
    } catch {
      // Error is surfaced from the store.
    }
  };

  return (
    <Screen scroll>
      <ScreenHeader title={t('admin.title')} subtitle={t('admin.lahorePrices')} />

      <View style={[styles.notice, { backgroundColor: theme.colors.infoSoft }]}>
        <Ionicons name="shield-checkmark-outline" size={18} color={theme.colors.info} />
        <Text style={[styles.noticeText, { color: theme.colors.info }]}>{t('admin.note')}</Text>
      </View>

      <ErrorBanner message={error} />
      {saved ? <Text style={[styles.saved, { color: theme.colors.success }]}>{saved}</Text> : null}

      <View style={styles.statsRow}>
        <StatTile icon="nutrition-outline" label={t('admin.foods')} value={String(foods.length)} />
        <View style={styles.gap} />
        <StatTile
          icon="checkmark-circle-outline"
          label={t('food.verified')}
          value={String(stats.verified)}
          color={theme.colors.success}
        />
      </View>
      <View style={styles.statsRow}>
        <StatTile
          icon="pricetag-outline"
          label={t('admin.prices')}
          value={String(stats.withPrice)}
          color={theme.colors.accent}
        />
        <View style={styles.gap} />
        <StatTile
          icon="time-outline"
          label={t('food.priceStale')}
          value={String(stats.stale)}
          color={theme.colors.warning}
        />
      </View>

      <Input
        label={t('admin.search')}
        icon="search-outline"
        value={query}
        onChangeText={setQuery}
        placeholder={t('admin.search')}
      />

      <Text style={[styles.section, { color: theme.colors.text }]}>{t('admin.priceEditor')}</Text>
      {visible.map(food => {
        const stale = isPriceStale(food);
        const editing = editingId === food.id;
        return (
          <Card key={food.id} style={styles.row}>
            <View style={styles.rowBody}>
              <Text style={[styles.name, { color: theme.colors.text }]}>{food.nameEn}</Text>
              <Text style={[styles.meta, { color: theme.colors.textMuted }]}>
                {food.category} · {formatMoney(food.pricePerKg, 'PKR')} / kg · {t('admin.averagePrice')}{' '}
                {formatMoney(pakistanAveragePrice(food.pricePerKg), 'PKR')}
              </Text>
              <Text style={[styles.meta, { color: theme.colors.textMuted }]}>
                {food.priceSource}
                {stale ? ` · ${t('food.priceStale')}` : ''}
              </Text>
              {editing ? (
                <View style={styles.editRow}>
                  <View style={styles.editInput}>
                    <Input
                      label={t('admin.editPrice')}
                      keyboardType="decimal-pad"
                      value={draft}
                      onChangeText={setDraft}
                    />
                  </View>
                  <Button
                    title={t('admin.savePrice')}
                    size="sm"
                    fullWidth={false}
                    loading={busy}
                    onPress={() => savePrice(food.id)}
                  />
                </View>
              ) : null}
            </View>
            <Ionicons
              name={stale ? 'alert-circle-outline' : 'checkmark-circle'}
              size={18}
              color={stale ? theme.colors.warning : theme.colors.success}
              onPress={() => startEdit(food.id, food.pricePerKg)}
            />
            {!editing ? (
              <Button
                title={t('admin.editPrice')}
                size="sm"
                variant="ghost"
                fullWidth={false}
                onPress={() => startEdit(food.id, food.pricePerKg)}
              />
            ) : null}
          </Card>
        );
      })}

      <View style={styles.actions}>
        {profile ? (
          <Button
            title={t('admin.openApp')}
            icon="home-outline"
            variant="secondary"
            onPress={() => navigation.navigate('Main')}
          />
        ) : null}
        <View style={styles.actionGap} />
        <Button
          title={t('profile.logout')}
          icon="log-out-outline"
          variant="outline"
          onPress={() => dispatch(logout())}
        />
      </View>
      <Text style={[styles.disclaimer, { color: theme.colors.textMuted }]}>{t('admin.note')}</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  notice: { flexDirection: 'row', alignItems: 'center', padding: 12, borderRadius: 14, marginBottom: 14 },
  noticeText: { flex: 1, fontSize: 11, lineHeight: 16, fontWeight: '600', marginLeft: 8 },
  saved: { fontSize: 12, fontWeight: '700', marginBottom: 10 },
  statsRow: { flexDirection: 'row', marginBottom: 9 },
  gap: { width: 9 },
  section: { fontSize: 16, fontWeight: '800', marginTop: 14, marginBottom: 9 },
  row: { flexDirection: 'row', alignItems: 'center', marginBottom: 7, paddingVertical: 11 },
  rowBody: { flex: 1, marginRight: 8 },
  name: { fontSize: 13, fontWeight: '700' },
  meta: { fontSize: 10, marginTop: 2 },
  editRow: { flexDirection: 'row', alignItems: 'flex-end', marginTop: 8 },
  editInput: { flex: 1, marginRight: 8 },
  actions: { marginTop: 16 },
  actionGap: { height: 10 },
  disclaimer: { fontSize: 10, lineHeight: 15, marginTop: 14 },
});
