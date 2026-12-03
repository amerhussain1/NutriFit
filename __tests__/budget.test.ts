import {
  budgetValidation,
  checkWeeklyBudget,
  dailyBudgetAmount,
  foodCost,
  formatBudgetPeriod,
  isPriceStale,
  minimumWeeklyBudget,
  planTotalCost,
  weeklyBudgetAmount,
} from '../src/utils/budget';
import type { DailyTargets, FoodItem, MealPlan, UserBudget } from '../src/types';

const weeklyBudget: UserBudget = {
  budgetPeriod: 'weekly',
  amount: 7000,
  currencyCode: 'PKR',
  countryCode: 'PK',
  city: 'Karachi',
};

function food(overrides: Partial<FoodItem> = {}): FoodItem {
  return {
    id: 'food-1',
    canonicalName: 'food-1',
    nameEn: 'Food',
    category: 'Ingredient',
    dietaryTags: [],
    allergenTags: [],
    mealTypes: ['lunch'],
    caloriesPer100g: 100,
    proteinPer100g: 5,
    carbsPer100g: 10,
    fatPer100g: 2,
    servingName: '100g',
    servingGrams: 100,
    pricePerKg: 120,
    currencyCode: 'PKR',
    priceSource: 'test',
    priceObservedAt: '2026-11-01T00:00:00Z',
    priceValidUntil: '2026-12-01T00:00:00Z',
    sourceName: 'test',
    verified: true,
    ...overrides,
  };
}

const targets: DailyTargets = { calories: 2000, protein: 100, carbs: 250, fat: 60, waterMl: 2500 };

describe('budget engine', () => {
  it('derives the daily allowance from the weekly budget (weekly / 7)', () => {
    expect(weeklyBudgetAmount(weeklyBudget)).toBe(7000);
    expect(dailyBudgetAmount(weeklyBudget)).toBe(1000);
    expect(dailyBudgetAmount({ ...weeklyBudget, amount: 0 })).toBe(0);
  });

  it('calculates ingredient cost from price per kg', () => {
    expect(foodCost(food(), 250)).toBe(30);
    expect(foodCost(food({ pricePerKg: 0 }), 250)).toBe(0);
  });

  it('flags missing, expired and old prices as stale', () => {
    const now = new Date('2026-11-06T00:00:00Z');
    expect(isPriceStale(food(), now)).toBe(false);
    expect(isPriceStale(food({ priceValidUntil: '2026-11-05T00:00:00Z' }), now)).toBe(true);
    expect(isPriceStale(food({ priceValidUntil: null, priceObservedAt: '2026-09-01T00:00:00Z' }), now)).toBe(
      true,
    );
    expect(isPriceStale(food({ pricePerKg: 0 }), now)).toBe(true);
  });

  it('validates a daily budget', () => {
    expect(budgetValidation({ estimatedCost: 900, dailyBudget: 1000 }).ok).toBe(true);
    expect(budgetValidation({ estimatedCost: 1050, dailyBudget: 1000 })).toEqual({
      ok: false,
      overBy: 50,
    });
  });

  it('sums plan cost and formats the weekly budget period', () => {
    const plan = {
      days: [{ estimatedCost: 123.4 }, { estimatedCost: 76.6 }],
    } as MealPlan;
    expect(planTotalCost(plan)).toBe(200);
    expect(formatBudgetPeriod('weekly')).toBe('perWeek');
  });
});

describe('minimum weekly budget (computed from prices, never hardcoded)', () => {
  // One food: Rs 120/kg, 100 kcal and 5 g protein per 100 g.
  // Cheapest per kcal: 120 / 1000 kcal = Rs 0.12/kcal -> 2000 kcal = Rs 240/day.
  // Cheapest per protein gram: 120 / 50 g = Rs 2.4/g -> 100 g = Rs 240/day.
  // Daily minimum Rs 240, weekly Rs 1,680.
  const catalogue = [food()];

  it('computes the minimum from the cheapest calorie and protein costs', () => {
    expect(minimumWeeklyBudget({ foods: catalogue, targets })).toEqual({
      minimum: 1680,
      pricesUnavailable: false,
    });
  });

  it('blocks a weekly amount below the minimum and allows at/above it', () => {
    expect(checkWeeklyBudget({ amount: 100, foods: catalogue, targets }).ok).toBe(false);
    expect(checkWeeklyBudget({ amount: 1679, foods: catalogue, targets }).ok).toBe(false);
    expect(checkWeeklyBudget({ amount: 1680, foods: catalogue, targets })).toEqual({
      ok: true,
      minimum: 1680,
      pricesUnavailable: false,
    });
    expect(checkWeeklyBudget({ amount: 5000, foods: catalogue, targets }).ok).toBe(true);
  });

  it('uses the larger of the calorie and protein floors', () => {
    // Cheap calories, expensive protein: 200 kcal/100g, 1 g protein/100g.
    const cheapCalories = food({
      id: 'cheap-cal',
      canonicalName: 'cheap-cal',
      caloriesPer100g: 200,
      proteinPer100g: 1,
      pricePerKg: 100,
    });
    // Per kcal: 100/2000 = Rs 0.05 -> Rs 100/day. Per protein gram:
    // 100/10 = Rs 10/g -> Rs 1,000/day. Protein floor wins: Rs 7,000/week.
    expect(minimumWeeklyBudget({ foods: [cheapCalories], targets })).toEqual({
      minimum: 7000,
      pricesUnavailable: false,
    });
  });

  it('blocks with prices unavailable when no food can be priced', () => {
    expect(minimumWeeklyBudget({ foods: [], targets })).toEqual({
      minimum: null,
      pricesUnavailable: true,
    });
    expect(minimumWeeklyBudget({ foods: [food({ pricePerKg: 0 })], targets })).toEqual({
      minimum: null,
      pricesUnavailable: true,
    });
    expect(
      checkWeeklyBudget({ amount: 100000, foods: [], targets }).pricesUnavailable,
    ).toBe(true);
    expect(checkWeeklyBudget({ amount: 100000, foods: [], targets }).ok).toBe(false);
  });

  it('blocks when no priced food supplies protein', () => {
    const noProtein = food({ proteinPer100g: 0 });
    expect(minimumWeeklyBudget({ foods: [noProtein], targets }).pricesUnavailable).toBe(true);
  });
});
