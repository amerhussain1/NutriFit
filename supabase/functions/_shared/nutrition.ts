import { dishCost } from './recipes.ts';
import type {
  ActivityLevel,
  DailyTargets,
  FoodItem,
  GoalMode,
  GoalType,
  Profile,
  Sex,
  UserBudget,
  UserGoal,
} from './types.ts';

const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

export const STALE_PRICE_DAYS = 45;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function calculateAge(dateOfBirth: string, now = new Date()): number {
  const dob = new Date(dateOfBirth);
  if (Number.isNaN(dob.getTime())) {
    return 0;
  }
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const month = now.getUTCMonth() - dob.getUTCMonth();
  if (month < 0 || (month === 0 && now.getUTCDate() < dob.getUTCDate())) {
    age -= 1;
  }
  return Math.max(0, age);
}

export function activityMultiplier(level: ActivityLevel): number {
  return ACTIVITY_MULTIPLIERS[level] ?? 1.55;
}

export function bmrMifflinStJeor(params: {
  sex: Sex;
  weightKg: number;
  heightCm: number;
  age: number;
}): number {
  const { sex, weightKg, heightCm, age } = params;
  const base = 10 * weightKg + 6.25 * heightCm - 5 * age;
  if (sex === 'male') {
    return base + 5;
  }
  if (sex === 'female') {
    return base - 161;
  }
  return base - 78;
}

export function safeCalorieTarget(params: {
  profile: Profile;
  goal: UserGoal;
}): { bmr: number; tdee: number; target: number; adjusted: boolean; notes: string[] } {
  const { profile, goal } = params;
  const age = calculateAge(profile.dateOfBirth);
  const bmr = Math.round(
    bmrMifflinStJeor({
      sex: profile.sex,
      weightKg: profile.weightKg,
      heightCm: profile.heightCm,
      age,
    }),
  );
  const tdee = Math.round(bmr * activityMultiplier(goal.activityLevel));
  const notes: string[] = [];
  const floor = profile.sex === 'male' ? 1500 : 1200;

  if (age > 0 && age < 18) {
    notes.push('Under 18: no calorie deficit or surplus was applied. Consult a qualified professional.');
    return { bmr, tdee, target: tdee, adjusted: true, notes };
  }

  let target = tdee;
  if (goal.goalType === 'loss') {
    target = Math.round(Math.max(floor, tdee - Math.min(500, tdee * 0.2)));
  } else if (goal.goalType === 'gain') {
    const mode = goal.goalMode ?? 'standard';
    if (mode === 'recomp') {
      target = tdee;
    } else if (mode === 'lean_gain') {
      target = Math.round(tdee + 175);
    } else {
      target = Math.round(tdee + 300);
    }
  }

  if (target !== tdee) {
    notes.push('Calorie target is an estimate and not medical advice.');
  }
  return { bmr, tdee, target, adjusted: target !== tdee, notes };
}

export function macroTargets(params: {
  calories: number;
  weightKg: number;
  goalType: GoalType;
  activityLevel: ActivityLevel;
  goalMode?: GoalMode;
}): { calories: number; protein: number; carbs: number; fat: number } {
  const { calories, weightKg, goalType, activityLevel, goalMode } = params;
  const mode = goalMode ?? 'standard';
  const highProtein = mode === 'lean_gain' || mode === 'recomp';
  const proteinPerKg =
    goalType === 'loss'
      ? 1.6
      : goalType === 'gain'
        ? highProtein
          ? 2.0
          : 1.8
        : activityLevel === 'sedentary'
          ? 1.2
          : 1.4;
  const protein = Math.round(Math.min(weightKg * proteinPerKg, weightKg * 2.2));
  const fat = Math.round((calories * 0.25) / 9);
  const carbs = Math.round(Math.max(0, (calories - protein * 4 - fat * 9) / 4));
  return { calories: Math.round(calories), protein, carbs, fat };
}

export function calculateDailyTargets(profile: Profile, goal: UserGoal): DailyTargets {
  const calorie = safeCalorieTarget({ profile, goal });
  const macros = macroTargets({
    calories: calorie.target,
    weightKg: profile.weightKg,
    goalType: goal.goalType,
    activityLevel: goal.activityLevel,
    goalMode: goal.goalMode,
  });
  const waterMl = Math.round(Math.min(4000, Math.max(1500, profile.weightKg * 35)));
  return { ...macros, waterMl };
}

export function nutritionForQuantity(food: FoodItem, grams: number) {
  const factor = grams / 100;
  return {
    calories: Math.round(food.caloriesPer100g * factor),
    protein: round1(food.proteinPer100g * factor),
    carbs: round1(food.carbsPer100g * factor),
    fat: round1(food.fatPer100g * factor),
  };
}

export function foodCost(food: FoodItem, grams: number): number {
  return round1((grams / 1000) * food.pricePerKg);
}

/** The budget is weekly only: the plan is a 7-day plan. */
export function weeklyBudgetAmount(budget: UserBudget): number {
  return Math.max(0, budget.amount);
}

/** Daily allowance derived from the weekly budget: weekly / 7. */
export function dailyBudgetAmount(budget: UserBudget): number {
  return weeklyBudgetAmount(budget) / 7;
}

/**
 * Minimum realistic weekly budget, computed from current catalogue
 * prices — never a hardcoded number. Mirrors src/utils/budget.ts:
 * cheapest cost per kcal and per gram of protein (dish costs come
 * from ingredients via dishCost), daily minimum is the larger of
 * the two, times 7 days, rounded up to the next Rs 10.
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
    cheapestPerKcal = Math.min(cheapestPerKcal, cost / (food.caloriesPer100g * 10));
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
  return { minimum: Math.ceil((dailyMinimum * 7) / 10) * 10, pricesUnavailable: false };
}

export function bmi(weightKg: number, heightCm: number): number {
  if (heightCm <= 0) {
    return 0;
  }
  const meters = heightCm / 100;
  return Number((weightKg / (meters * meters)).toFixed(1));
}

export function isUnderweightBmi(value: number): boolean {
  return Number(value.toFixed(1)) <= 18.5;
}

export function isSafeWeightLoss(weightKg: number, heightCm: number): boolean {
  return !isUnderweightBmi(bmi(weightKg, heightCm));
}

export function isSafeTargetWeight(
  goalType: GoalType,
  currentWeightKg: number,
  targetWeightKg: number,
  heightCm: number,
): boolean {
  if (goalType === 'loss') {
    if (!(targetWeightKg < currentWeightKg)) {
      return false;
    }
    if (isUnderweightBmi(bmi(targetWeightKg, heightCm))) {
      return false;
    }
  }
  if (goalType === 'gain' && !(targetWeightKg > currentWeightKg)) {
    return false;
  }
  return true;
}

export function isPriceStale(food: FoodItem, now = new Date()): boolean {
  if (food.pricePerKg <= 0) {
    return true;
  }
  if (!food.priceValidUntil) {
    const observed = new Date(food.priceObservedAt);
    const ageDays = (now.getTime() - observed.getTime()) / 86400000;
    return ageDays > STALE_PRICE_DAYS;
  }
  return new Date(food.priceValidUntil).getTime() < now.getTime();
}
