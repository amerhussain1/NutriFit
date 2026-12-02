import type { BudgetPeriod, FoodItem, MealPlan, UserBudget } from '../types';

export const STALE_PRICE_DAYS = 45;

/** Lahore is the main city: seed and fetched prices are Lahore prices. */
export const MAIN_CITY = 'Lahore';

/** Relative price level per Pakistani city (Lahore = 1.05 in the old base). */
export const PAKISTAN_CITY_FACTORS: Record<string, number> = {
  Karachi: 1.08,
  Lahore: 1.05,
  Islamabad: 1.12,
  Rawalpindi: 1.04,
  Faisalabad: 0.98,
  Multan: 0.96,
  Peshawar: 0.97,
  Quetta: 1.02,
};

export const PAKISTAN_CITIES = Object.keys(PAKISTAN_CITY_FACTORS);

/**
 * Derive another Pakistani city's price from the Lahore price.
 * otherCityPrice = lahorePrice * (cityFactor[city] / cityFactor['Lahore'])
 */
export function priceForCity(lahorePrice: number, city: string): number {
  const factor = PAKISTAN_CITY_FACTORS[city] ?? PAKISTAN_CITY_FACTORS.Lahore;
  const lahoreFactor = PAKISTAN_CITY_FACTORS.Lahore;
  return Math.round(((lahorePrice * factor) / lahoreFactor) * 10) / 10;
}

/** Mean price across all 8 Pakistani cities, from a Lahore price. */
export function pakistanAveragePrice(lahorePrice: number): number {
  const total = PAKISTAN_CITIES.reduce((sum, city) => sum + priceForCity(lahorePrice, city), 0);
  return Math.round((total / PAKISTAN_CITIES.length) * 10) / 10;
}

export function dailyBudgetAmount(budget: UserBudget, daysInMonth = 30): number {
  const amount = Math.max(0, budget.amount);
  return budget.budgetPeriod === 'monthly' ? amount / daysInMonth : amount;
}

export function foodCost(food: FoodItem, grams: number): number {
  const cost = (grams / 1000) * food.pricePerKg;
  return Math.round(cost * 10) / 10;
}

export function isPriceStale(food: FoodItem, now = new Date()): boolean {
  if (food.pricePerKg <= 0) {
    return true;
  }
  if (!food.priceValidUntil) {
    const observed = new Date(food.priceObservedAt);
    // A missing or unparseable observation date cannot prove the price
    // is fresh; treat it as stale rather than silently trusting it.
    if (Number.isNaN(observed.getTime())) {
      return true;
    }
    const ageDays = (now.getTime() - observed.getTime()) / 86400000;
    return ageDays > STALE_PRICE_DAYS;
  }
  return new Date(food.priceValidUntil).getTime() < now.getTime();
}

export function planTotalCost(plan: MealPlan): number {
  return Math.round(
    plan.days.reduce((sum, day) => sum + day.estimatedCost, 0) * 10,
  ) / 10;
}

export function weeklyGroceryEstimate(plan: MealPlan): number {
  return planTotalCost(plan);
}

export function budgetValidation(params: {
  estimatedCost: number;
  dailyBudget: number;
}): { ok: boolean; overBy: number } {
  const overBy = Math.max(0, Math.round((params.estimatedCost - params.dailyBudget) * 10) / 10);
  return { ok: overBy <= 0, overBy };
}

export function formatBudgetPeriod(period: BudgetPeriod): 'perDay' | 'perMonth' {
  return period === 'monthly' ? 'perMonth' : 'perDay';
}
