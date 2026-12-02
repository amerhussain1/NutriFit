import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { useTranslation } from 'react-i18next';
import Screen from '../../components/common/Screen';
import ScreenHeader from '../../components/common/ScreenHeader';
import Card from '../../components/common/Card';
import Button from '../../components/common/Button';
import EmptyState from '../../components/common/EmptyState';
import ProgressBar from '../../components/common/ProgressBar';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import {
  createGroceryList,
  markGroceryPurchased,
} from '../../store/slices/dataSlice';
import { formatMoney } from '../../utils/format';
import { groceryTotals } from '../../utils/plan';
import { useAppTheme } from '../../theme';
import type { GroceryItem } from '../../types';
import type { RootStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Grocery'>;

export default function GroceryScreen({ navigation }: Props) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { plan, foods, groceryList, busy } = useAppSelector(state => state.data);
  const session = useAppSelector(state => state.auth.session);
  const userId = session?.user.id ?? 'demo-user';
  // Which dish headings are expanded. Collapsed by default: tap a dish
  // to show its ingredients, tap again to hide them.
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const build = async () => {
    if (!plan || busy) {
      return;
    }
    await dispatch(createGroceryList({ userId, plan, foods }));
  };

  const togglePurchased = (item: GroceryItem) => {
    if (!groceryList || busy) {
      return;
    }
    dispatch(
      markGroceryPurchased({
        userId,
        list: groceryList,
        itemId: item.id,
        purchased: !item.purchased,
      }),
    );
  };

  const formatQuantity = (grams: number): string =>
    grams >= 1000 ? `${Math.round((grams / 1000) * 10) / 10} kg` : `${grams} g`;

  const items = groceryList?.items ?? [];
  const parents = items.filter(item => item.isDishParent);
  const standalone = items.filter(item => !item.isDishParent && !item.parentDishId);
  const childrenOf = (parent: GroceryItem) =>
    items.filter(item => item.parentDishId === parent.foodItemId);
  // A dish heading counts as ticked when every ingredient below it is
  // ticked — even if the ingredients were ticked one by one. Its stored
  // purchased flag alone is not enough: ticking children individually
  // does not flip the parent row in the database.
  const parentTicked = (parent: GroceryItem, children: GroceryItem[]): boolean =>
    children.length > 0 ? children.every(child => child.purchased) : parent.purchased;
  const toggleParentPurchased = (parent: GroceryItem, children: GroceryItem[]) => {
    if (!groceryList || busy) {
      return;
    }
    // Ticking the heading ticks/unticks all its ingredients (the API
    // updates the parent row and every child row in Supabase too).
    dispatch(
      markGroceryPurchased({
        userId,
        list: groceryList,
        itemId: parent.id,
        purchased: !parentTicked(parent, children),
      }),
    );
  };

  // Progress and totals count buyable rows only (ingredients and
  // standalone foods). Dish headings carry no price and are not counted.
  const leafItems = items.filter(item => !item.isDishParent);
  const purchased = leafItems.filter(item => item.purchased).length;
  const total = leafItems.length;
  const { estimate, purchasedTotal, remainingTotal } = groceryTotals(items);
  const stale = items.some(item => item.priceStale);

  const renderCheck = (checked: boolean) => (
    <View
      style={[
        styles.check,
        {
          backgroundColor: checked ? theme.colors.success : 'transparent',
          borderColor: checked ? theme.colors.success : theme.colors.borderStrong,
        },
      ]}
    >
      {checked ? <Ionicons name="checkmark" size={15} color="#FFFFFF" /> : null}
    </View>
  );

  const renderLeafRow = (item: GroceryItem, indented: boolean) => (
    <Card
      key={item.id}
      style={StyleSheet.flatten([styles.item, indented ? styles.childItem : undefined])}
      onPress={() => togglePurchased(item)}
    >
      <View style={styles.itemRow}>
        {renderCheck(item.purchased)}
        <View style={styles.itemBody}>
          <Text
            numberOfLines={2}
            style={[
              styles.itemName,
              {
                color: theme.colors.text,
                textDecorationLine: item.purchased ? 'line-through' : 'none',
              },
            ]}
          >
            {item.name}
          </Text>
          <Text style={[styles.itemMeta, { color: theme.colors.textMuted }]}>
            {formatQuantity(item.quantityGrams)}
            {item.costUnavailable
              ? ` · ${t('grocery.priceUnavailable')}`
              : ` · ${formatMoney(item.estimatedCost, plan?.currencyCode ?? 'PKR')}`}
          </Text>
        </View>
        <View style={styles.itemAction}>
          <Button
            title={item.purchased ? t('grocery.purchased') : t('grocery.pending')}
            size="sm"
            variant={item.purchased ? 'secondary' : 'ghost'}
            fullWidth={false}
            onPress={() => togglePurchased(item)}
          />
        </View>
      </View>
    </Card>
  );

  return (
    <Screen scroll>
      <ScreenHeader title={t('grocery.title')} subtitle={t('grocery.estimate')} onBack={() => navigation.goBack()} />

      {!plan || !groceryList ? (
        <Card>
          <EmptyState
            icon="cart-outline"
            title={t('grocery.empty')}
            body={plan ? t('grocery.emptyBody') : t('home.noPlanBody')}
            actionTitle={plan ? t('grocery.generate') : t('plan.generate')}
            onAction={plan ? build : () => navigation.navigate('Main', { screen: 'PlanTab' })}
          />
        </Card>
      ) : (
        <>
          <Card elevated>
            <View style={styles.summaryRow}>
              <View>
                <Text style={[styles.total, { color: theme.colors.text }]}>
                  {formatMoney(estimate, plan.currencyCode)}
                </Text>
                <Text style={[styles.totalLabel, { color: theme.colors.textMuted }]}>
                  {t('grocery.estimate')}
                </Text>
              </View>
              <View style={[styles.countPill, { backgroundColor: theme.colors.successSoft }]}>
                <Text style={[styles.countText, { color: theme.colors.success }]}>
                  {purchased}/{total}
                </Text>
              </View>
            </View>
            <ProgressBar value={purchased} max={Math.max(1, total)} color={theme.colors.accent} height={7} />
            <View style={styles.amountsRow}>
              <Text style={[styles.amountText, { color: theme.colors.text }]}>
                {t('grocery.remaining')}: {formatMoney(remainingTotal, plan.currencyCode)}
              </Text>
              <Text style={[styles.amountText, { color: theme.colors.textMuted }]}>
                {t('grocery.purchasedAmount')}: {formatMoney(purchasedTotal, plan.currencyCode)}
              </Text>
            </View>
            {stale ? (
              <View style={[styles.warning, { backgroundColor: theme.colors.warningSoft }]}>
                <Ionicons name="time-outline" size={15} color={theme.colors.warning} />
                <Text style={[styles.warningText, { color: theme.colors.warning }]}>{t('budget.staleWarning')}</Text>
              </View>
            ) : null}
          </Card>

          <View style={styles.listHeader}>
            <Text style={[styles.listTitle, { color: theme.colors.text }]}>{groceryList.title}</Text>
            <Button title={t('grocery.generate')} size="sm" variant="ghost" fullWidth={false} onPress={build} loading={busy} />
          </View>

          {parents.map(parent => {
            const children = childrenOf(parent);
            const ticked = parentTicked(parent, children);
            const isOpen = Boolean(expanded[parent.id]);
            const ingredientsTotal = children
              .filter(child => !child.costUnavailable)
              .reduce((sum, child) => sum + child.estimatedCost, 0);
            return (
              <View key={parent.id}>
                <Card
                  style={styles.item}
                  onPress={children.length > 0 ? () => setExpanded(current => ({ ...current, [parent.id]: !current[parent.id] })) : undefined}
                >
                  <View style={styles.itemRow}>
                    <Pressable
                      onPress={() => toggleParentPurchased(parent, children)}
                      hitSlop={8}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: ticked }}
                    >
                      {renderCheck(ticked)}
                    </Pressable>
                    <View style={styles.itemBody}>
                      <Text
                        numberOfLines={2}
                        style={[
                          styles.itemName,
                          {
                            color: theme.colors.text,
                            textDecorationLine: ticked ? 'line-through' : 'none',
                          },
                        ]}
                      >
                        {parent.name}
                      </Text>
                      <Text style={[styles.itemMeta, { color: theme.colors.textMuted }]}>
                        {t('grocery.dish')} · {formatQuantity(parent.quantityGrams)}
                        {children.length > 0
                          ? ` · ${t('grocery.ingredientsTotal', { amount: formatMoney(ingredientsTotal, plan.currencyCode) })}`
                          : ''}
                        {parent.costUnavailable ? ` · ${t('grocery.priceUnavailable')}` : ''}
                      </Text>
                    </View>
                    {children.length > 0 ? (
                      <Ionicons
                        name={isOpen ? 'chevron-up' : 'chevron-down'}
                        size={18}
                        color={theme.colors.textMuted}
                      />
                    ) : null}
                    <View style={styles.itemAction}>
                      <Button
                        title={ticked ? t('grocery.purchased') : t('grocery.pending')}
                        size="sm"
                        variant={ticked ? 'secondary' : 'ghost'}
                        fullWidth={false}
                        onPress={() => toggleParentPurchased(parent, children)}
                      />
                    </View>
                  </View>
                </Card>
                {isOpen ? children.map(child => renderLeafRow(child, true)) : null}
              </View>
            );
          })}

          {standalone.map(item => renderLeafRow(item, false))}
          {stale ? (
            <Text style={[styles.disclaimer, { color: theme.colors.textMuted }]}>{t('budget.staleWarning')}</Text>
          ) : null}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  summaryRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  total: { fontSize: 26, fontWeight: '800', flexShrink: 1 },
  totalLabel: { fontSize: 11, marginTop: 2 },
  countPill: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, flexShrink: 0 },
  countText: { fontSize: 13, fontWeight: '800' },
  warning: { flexDirection: 'row', alignItems: 'center', padding: 9, borderRadius: 10, marginTop: 10 },
  amountsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  amountText: { fontSize: 12, fontWeight: '700', flexShrink: 1 },
  warningText: { fontSize: 10, fontWeight: '600', marginLeft: 6, flex: 1 },
  listHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginTop: 20, marginBottom: 8 },
  childItem: { marginLeft: 24, borderLeftWidth: 2 },
  listTitle: { fontSize: 16, fontWeight: '800', flex: 1, flexShrink: 1 },
  item: { marginBottom: 8, paddingVertical: 10, paddingHorizontal: 12 },
  itemRow: { flexDirection: 'row', alignItems: 'center' },
  check: {
    width: 24,
    height: 24,
    borderRadius: 8,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    flexShrink: 0,
  },
  itemBody: { flex: 1, flexShrink: 1, minWidth: 0, marginRight: 8 },
  itemAction: { flexShrink: 0, marginLeft: 6 },
  itemName: { fontSize: 13, fontWeight: '700' },
  itemMeta: { fontSize: 10, marginTop: 2 },
  disclaimer: { fontSize: 10, lineHeight: 15, marginTop: 12 },
});
