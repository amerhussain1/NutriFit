import type { BudgetPeriod, DailyTargets, FoodItem, MealPlan, UserBudget } from '../types';
import { dishCost } from '../constants/recipes';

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

/** The budget is weekly only: the plan is a 7-day plan. */
export function weeklyBudgetAmount(budget: UserBudget): number {
  return Math.max(0, budget.amount);
}

/** Daily allowance derived from the weekly budget: weekly / 7. */
export function dailyBudgetAmount(budget: UserBudget): number {
  return weeklyBudgetAmount(budget) / 7;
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

export function formatBudgetPeriod(_period: BudgetPeriod): 'perWeek' {
  return 'perWeek';
}

/**
 * Minimum realistic weekly budget, computed from current catalogue
 * prices — never a hardcoded number. For each food, its cost for 1000 g
 * comes from dishCost, so a cooked dish is priced from its ingredients,
 * never from an old ready-made dish price. The cheapest cost per kcal
 * and the cheapest cost per gram of protein each give a daily floor;
 * the day must meet both the calorie and the protein target, so the
 * daily minimum is the larger of the two, times 7 days, rounded up to
 * the next Rs 10. Returns pricesUnavailable when no priced food can
 * meet the targets (no prices at all, or no protein source), so the
 * caller must block instead of letting a too-low budget through.
 */
export function minimumWeeklyBudget(params: {
  foods: FoodItem[];
  targets: DailyTargets;
}): { minimum: number | null; pricesUnavailable: boolean } {
  const { foods, targets } = params;
  if (!targets || targets.calories <= 0 || targets.protein <= 0) {
    return { minimum: null, pricesUnavailable: true };
  }
  let cheapestPerKcal = Number.POSITIVE_INFINITY;
  let cheapestPerProteinGram = Number.POSITIVE_INFINITY;
  for (const food of foods) {
    if (food.caloriesPer100g <= 0) {
      continue;
    }
    const { cost, unavailable } = dishCost(food, 1000, foods);
    if (unavailable || cost <= 0) {
      continue;
    }
    const kcalPerKg = food.caloriesPer100g * 10;
    cheapestPerKcal = Math.min(cheapestPerKcal, cost / kcalPerKg);
    if (food.proteinPer100g > 0) {
      cheapestPerProteinGram = Math.min(
        cheapestPerProteinGram,
        cost / (food.proteinPer100g * 10),
      );
    }
  }
  if (!Number.isFinite(cheapestPerKcal) || !Number.isFinite(cheapestPerProteinGram)) {
    return { minimum: null, pricesUnavailable: true };
  }
  const dailyMinimum = Math.max(
    cheapestPerKcal * targets.calories,
    cheapestPerProteinGram * targets.protein,
  );
  if (!Number.isFinite(dailyMinimum) || dailyMinimum <= 0) {
    return { minimum: null, pricesUnavailable: true };
  }
  const weekly = Math.ceil((dailyMinimum * 7) / 10) * 10;
  return { minimum: weekly, pricesUnavailable: false };
}

/** Block a weekly amount below the computed minimum (or with no prices). */
export function checkWeeklyBudget(params: {
  amount: number;
  foods: FoodItem[];
  targets: DailyTargets;
}): { ok: boolean; minimum: number | null; pricesUnavailable: boolean } {
  const { minimum, pricesUnavailable } = minimumWeeklyBudget({
    foods: params.foods,
    targets: params.targets,
  });
  if (pricesUnavailable || minimum === null) {
    return { ok: false, minimum: null, pricesUnavailable: true };
  }
  return { ok: params.amount >= minimum, minimum, pricesUnavailable: false };
}
