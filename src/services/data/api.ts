import { isSupabaseConfigured } from '../../config/env';
import { getSeedFoods } from '../../constants/foodSeed';
import type {
  AppStateSnapshot,
  BudgetPeriod,
  DailyTargets,
  FoodItem,
  FoodLog,
  GroceryList,
  MealPlan,
  MealPlanDay,
  MealPlanItem,
  MealType,
  Profile,
  ReplacementRequest,
  UserBudget,
  UserGoal,
  UserPreferences,
  WaterLog,
  WeightLog,
} from '../../types';
import {
  buildGroceryList,
  generateLocalPlan,
  replaceMealItem,
  replacementCandidates,
} from '../../utils/plan';
import { priceForCity } from '../../utils/budget';
import {
  TARGET_WEIGHT_GAIN_MESSAGE,
  TARGET_WEIGHT_LOSS_MESSAGE,
} from '../../utils/goalValidation';
import { supabase } from '../supabase/client';
import {
  emptyLocalState,
  loadLocalState,
  updateLocalState,
  type LocalState,
} from './localStore';

function shouldUseLocal(userId: string): boolean {
  return !isSupabaseConfigured || userId === 'demo-user';
}

async function functionErrorMessage(error: unknown): Promise<string> {
  const fallback = error instanceof Error ? error.message : 'Edge Function request failed.';
  const context = (error as { context?: Response | undefined })?.context;
  if (!context) {
    return fallback;
  }
  try {
    const body = await context.clone().json();
    if (body && typeof body === 'object') {
      const message = (body as { error?: unknown; message?: unknown }).error ?? (body as { message?: unknown }).message;
      if (typeof message === 'string' && message.trim()) {
        return message;
      }
    }
  } catch {
    try {
      const text = await context.clone().text();
      if (text.trim()) {
        return text.trim().slice(0, 300);
      }
    } catch {
      // Keep the original error message.
    }
  }
  return fallback;
}

function requireClient() {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }
  return supabase;
}

function mapProfile(row: Record<string, any>): Profile {
  return {
    id: row.id,
    fullName: row.full_name ?? '',
    dateOfBirth: row.date_of_birth ?? '1995-01-01',
    sex: row.sex ?? 'other',
    heightCm: Number(row.height_value ?? 170),
    weightKg: Number(row.current_weight_value ?? 70),
    countryCode: 'PK',
    city: row.city && row.country_code === 'PK' ? row.city : 'Lahore',
    language: row.preferred_language ?? 'en',
    units: row.units ?? 'metric',
    createdAt: row.created_at ?? new Date().toISOString(),
    updatedAt: row.updated_at ?? new Date().toISOString(),
  };
}

function mapFoodRow(row: Record<string, any>, countryCode: string, city: string): FoodItem {
  const prices = Array.isArray(row.food_prices) ? row.food_prices : [];
  const pkPrices = prices.filter((p: Record<string, any>) => p.country_code === 'PK');
  const cityPrice = pkPrices.find(
    (p: Record<string, any>) => p.city?.toLowerCase() === city.toLowerCase(),
  );
  const lahorePrice = pkPrices.find(
    (p: Record<string, any>) => p.city?.toLowerCase() === 'lahore',
  );
  // Lahore is the source of truth. A city with no price row of its own is
  // derived from Lahore; a legacy IN row is never used.
  const price = cityPrice ?? lahorePrice ?? pkPrices[0];
  const servings = Array.isArray(row.food_servings) ? row.food_servings : [];
  const serving = servings[0];

  let pricePerKg = 0;
  if (price) {
    const amount = Number(price.price_amount ?? 0);
    const quantity = Number(price.quantity_amount ?? 1) || 1;
    const unit = String(price.quantity_unit ?? 'kg').toLowerCase();
    const basePerKg =
      unit === 'kg' || unit === 'l'
        ? amount / quantity
        : unit === 'dozen'
          ? (amount / quantity) * (1000 / 600)
          : (amount / quantity) * 1000;
    pricePerKg = price === cityPrice || !lahorePrice ? basePerKg : priceForCity(basePerKg, city);
    // Derive from Lahore only when the row we used IS the Lahore row.
    if (price === lahorePrice && city.toLowerCase() !== 'lahore') {
      pricePerKg = priceForCity(basePerKg, city);
    }
  }

  return {
    id: row.id,
    canonicalName: row.canonical_name ?? row.name_en,
    nameEn: row.name_en ?? row.canonical_name,
    nameUr: row.name_ur,
    nameRomanUr: row.name_roman_ur,
    nameHi: null,
    category: row.category ?? 'Other',
    dietaryTags: row.dietary_tags ?? [],
    allergenTags: row.allergen_tags ?? [],
    mealTypes: row.meal_types ?? ['breakfast', 'lunch', 'dinner', 'snack'],
    caloriesPer100g: Number(row.calories_per_100g ?? 0),
    proteinPer100g: Number(row.protein_per_100g ?? 0),
    carbsPer100g: Number(row.carbs_per_100g ?? 0),
    fatPer100g: Number(row.fat_per_100g ?? 0),
    fiberPer100g: row.fiber_per_100g != null ? Number(row.fiber_per_100g) : null,
    servingName: serving?.serving_name ?? '100g',
    servingGrams: Number(serving?.grams ?? 100),
    pricePerKg: Math.round(pricePerKg * 100) / 100,
    currencyCode: 'PKR',
    priceSource: price?.price_source ?? 'Local price unavailable',
    priceObservedAt: price?.observed_at ?? new Date(0).toISOString(),
    priceValidUntil: price?.valid_until ?? null,
    sourceName: row.source_name ?? 'Unknown source',
    verified: Boolean(row.verified_at),
    instructions: row.preparation_notes ?? undefined,
  };
}

function mapPlanItem(row: Record<string, any>): MealPlanItem {
  return {
    id: row.id,
    foodItemId: row.food_item_id,
    foodName: row.food_name ?? row.food_items?.name_en ?? 'Meal',
    mealType: row.meal_type,
    quantityGrams: Number(row.quantity_grams ?? 0),
    servingDescription: row.serving_description ?? '',
    calories: Number(row.calories ?? 0),
    protein: Number(row.protein ?? 0),
    carbs: Number(row.carbohydrates ?? 0),
    fat: Number(row.fat ?? 0),
    estimatedCost: Number(row.estimated_cost ?? 0),
    preparationInstructions: row.preparation_instructions ?? '',
    completionStatus: Boolean(row.completion_status),
  };
}

function mapPlan(row: Record<string, any>): MealPlan {
  const days: MealPlanDay[] = (row.meal_plan_days ?? [])
    .slice()
    .sort((a: Record<string, any>, b: Record<string, any>) =>
      String(a.plan_date).localeCompare(String(b.plan_date)),
    )
    .map((day: Record<string, any>) => ({
      id: day.id,
      planDate: day.plan_date,
      targetCalories: Number(day.target_calories ?? 0),
      estimatedCost: Number(day.estimated_cost ?? 0),
      currencyCode: day.currency_code ?? row.currency_code ?? 'PKR',
      items: (day.meal_plan_items ?? []).map(mapPlanItem),
    }));

  return {
    id: row.id,
    title: row.title,
    startDate: row.start_date,
    endDate: row.end_date,
    goalSnapshot: {
      goalType: row.goal_snapshot?.goalType ?? row.goal_snapshot?.goal_type ?? 'maintain',
      targetWeightKg: row.goal_snapshot?.targetWeightKg ?? 0,
      activityLevel: row.goal_snapshot?.activityLevel ?? 'moderate',
    },
    budgetSnapshot: {
      budgetPeriod: 'weekly',
      amount: row.budget_snapshot?.amount ?? 0,
      currencyCode: row.currency_code ?? 'PKR',
      countryCode: 'PK',
      city: '',
    },
    currencyCode: row.currency_code ?? 'PKR',
    status: row.status ?? 'active',
    days,
    createdAt: row.created_at ?? new Date().toISOString(),
  };
}

export async function fetchFoods(profile: Profile): Promise<FoodItem[]> {
  const safeProfile: Profile = {
    ...profile,
    countryCode: 'PK',
    city: profile.city || 'Lahore',
  };
  if (!isSupabaseConfigured || !supabase) {
    const foods = getSeedFoods('PK', safeProfile.city);
    const overrides = (await loadLocalState()).localPriceOverrides ?? {};
    return foods.map(food => {
      const override = overrides[food.id];
      return override
        ? { ...food, pricePerKg: override.pricePerKg, priceSource: override.source, priceObservedAt: override.observedAt }
        : food;
    });
  }
  const { data, error } = await supabase
    .from('food_items')
    .select('*, food_servings(*), food_prices(*)')
    .eq('is_active', true)
    .contains('country_availability', ['PK']);
  if (error || !data) {
    return getSeedFoods('PK', safeProfile.city);
  }
  const mapped = data.map(row => mapFoodRow(row, 'PK', safeProfile.city));
  return mapped.filter(food => food.caloriesPer100g > 0);
}

/** True when the user is in admin_users (Supabase). Demo users are never admins. */
export async function isAdmin(userId: string): Promise<boolean> {
  if (shouldUseLocal(userId)) {
    return false;
  }
  const client = requireClient();
  const { data, error } = await client
    .from('admin_users')
    .select('user_id')
    .eq('user_id', userId)
    .maybeSingle();
  return !error && Boolean(data);
}

/**
 * Save a Lahore price for one food. Supabase: upsert the PK/Lahore row in
 * food_prices (RLS allows this only for admins — a non-admin gets an
 * error, never a silent success). Demo/local: store an override in
 * AsyncStorage so the dashboard shows the new price immediately.
 */
export async function updateFoodPrice(
  userId: string,
  foodItemId: string,
  pricePerKg: number,
  source = 'Admin update',
): Promise<void> {
  if (!Number.isFinite(pricePerKg) || pricePerKg <= 0) {
    throw new Error('Enter a price above zero.');
  }
  if (shouldUseLocal(userId)) {
    await updateLocalState(state => ({
      ...state,
      localPriceOverrides: {
        ...(state.localPriceOverrides ?? {}),
        [foodItemId]: {
          pricePerKg: Math.round(pricePerKg * 100) / 100,
          source,
          observedAt: new Date().toISOString(),
        },
      },
    }));
    return;
  }
  const client = requireClient();
  const now = new Date();
  const validUntil = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const { data: existing } = await client
    .from('food_prices')
    .select('id')
    .eq('food_item_id', foodItemId)
    .eq('country_code', 'PK')
    .eq('city', 'Lahore')
    .maybeSingle();
  const row = {
    food_item_id: foodItemId,
    country_code: 'PK',
    city: 'Lahore',
    price_amount: Math.round(pricePerKg * 100) / 100,
    currency_code: 'PKR',
    quantity_amount: 1000,
    quantity_unit: 'g',
    price_source: source,
    observed_at: now.toISOString(),
    valid_until: validUntil.toISOString(),
  };
  const { error } = existing?.id
    ? await client.from('food_prices').update(row).eq('id', existing.id)
    : await client.from('food_prices').insert(row);
  if (error) {
    throw new Error(error.message);
  }
}

export async function fetchProfile(userId: string): Promise<Profile | null> {
  if (shouldUseLocal(userId)) {
    const state = await loadLocalState();
    return state.profile;
  }
  const client = requireClient();
  const { data, error } = await client.from('profiles').select('*').eq('id', userId).maybeSingle();
  if (error || !data) {
    return null;
  }
  return mapProfile(data);
}

export async function saveProfile(userId: string, profile: Profile): Promise<void> {
  if (shouldUseLocal(userId)) {
    await updateLocalState(state => ({ ...state, profile: { ...profile, id: userId } }));
    return;
  }
  const client = requireClient();
  const { error } = await client.from('profiles').upsert({
    id: userId,
    full_name: profile.fullName,
    date_of_birth: profile.dateOfBirth,
    sex: profile.sex,
    height_value: profile.heightCm,
    height_unit: 'cm',
    current_weight_value: profile.weightKg,
    weight_unit: 'kg',
    country_code: profile.countryCode,
    city: profile.city,
    preferred_language: profile.language,
    units: profile.units,
    updated_at: new Date().toISOString(),
  });
  if (error) {
    throw new Error(error.message);
  }
}

export async function saveGoal(userId: string, goal: UserGoal): Promise<void> {
  if (shouldUseLocal(userId)) {
    await updateLocalState(state => ({ ...state, goal }));
    return;
  }
  const client = requireClient();
   const { error } = await client.from('user_goals').upsert(
     {
       user_id: userId,
       goal_type: goal.goalType,
       target_weight: goal.targetWeightKg,
       target_date: goal.targetDate ?? null,
       activity_level: goal.activityLevel,
       goal_mode: goal.goalMode ?? 'standard',
       bmi: goal.bmi ?? null,
       updated_at: new Date().toISOString(),
     },
     { onConflict: 'user_id' },
   );
  if (error) {
    throw new Error(error.message);
  }
}

export async function savePreferences(
  userId: string,
  preferences: UserPreferences,
): Promise<void> {
  if (shouldUseLocal(userId)) {
    await updateLocalState(state => ({ ...state, preferences }));
    return;
  }
  const client = requireClient();
  const { error } = await client.from('user_preferences').upsert(
    {
      user_id: userId,
      diet_type: preferences.dietType,
      allergies: preferences.allergies,
      excluded_ingredients: preferences.excludedIngredients,
      disliked_foods: preferences.dislikedFoods,
      preferred_foods: preferences.preferredFoods,
      cooking_constraints: preferences.cookingConstraints,
      meal_schedule: preferences.mealSchedule,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  );
  if (error) {
    throw new Error(error.message);
  }
}

export async function saveBudget(userId: string, budget: UserBudget): Promise<void> {
  if (shouldUseLocal(userId)) {
    await updateLocalState(state => ({ ...state, budget }));
    return;
  }
  const client = requireClient();
  const { error } = await client.from('user_budgets').upsert(
    {
      user_id: userId,
      budget_period: budget.budgetPeriod,
      amount: budget.amount,
      currency_code: budget.currencyCode,
      country_code: budget.countryCode,
      city: budget.city,
      effective_from: new Date().toISOString().slice(0, 10),
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  );
  if (error) {
    throw new Error(error.message);
  }
}

export async function fetchSnapshot(userId: string): Promise<AppStateSnapshot> {
  if (shouldUseLocal(userId)) {
    const state = await loadLocalState();
    return {
      profile: state.profile,
      goal: state.goal,
      preferences: state.preferences,
      budget: state.budget,
      plan: state.plan,
      foodLogs: state.foodLogs,
      weightLogs: state.weightLogs,
      waterLogs: state.waterLogs,
      favorites: state.favorites,
      groceryList: state.groceryList,
    };
  }
  const client = requireClient();
  const profile = await fetchProfile(userId);

  const [goalRes, prefsRes, budgetRes, planRes, logsRes, weightsRes, waterRes, favoritesRes, groceryRes] =
    await Promise.all([
      client.from('user_goals').select('*').eq('user_id', userId).maybeSingle(),
      client.from('user_preferences').select('*').eq('user_id', userId).maybeSingle(),
      client.from('user_budgets').select('*').eq('user_id', userId).maybeSingle(),
      client
        .from('meal_plans')
        .select('*, meal_plan_days(*, meal_plan_items(*))')
        .eq('user_id', userId)
        .eq('status', 'active')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      client
        .from('food_logs')
        .select('*')
        .eq('user_id', userId)
        .order('consumed_at', { ascending: false })
        .limit(200),
      client
        .from('weight_logs')
        .select('*')
        .eq('user_id', userId)
        .order('measured_at', { ascending: true })
        .limit(365),
      client
        .from('water_logs')
        .select('*')
        .eq('user_id', userId)
        .order('consumed_at', { ascending: false })
        .limit(200),
      client.from('user_favorites').select('*').eq('user_id', userId),
      client
        .from('grocery_lists')
        .select('*, grocery_list_items(*)')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

   const goal: UserGoal | null = goalRes.data
     ? {
         goalType: goalRes.data.goal_type,
         targetWeightKg: Number(goalRes.data.target_weight ?? 0),
         activityLevel: goalRes.data.activity_level,
         targetDate: goalRes.data.target_date,
         goalMode: goalRes.data.goal_mode ?? 'standard',
         bmi: goalRes.data.bmi != null ? Number(goalRes.data.bmi) : undefined,
       }
     : null;

  const preferences: UserPreferences | null = prefsRes.data
    ? {
        dietType: prefsRes.data.diet_type,
        allergies: prefsRes.data.allergies ?? [],
        excludedIngredients: prefsRes.data.excluded_ingredients ?? [],
        dislikedFoods: prefsRes.data.disliked_foods ?? [],
        preferredFoods: prefsRes.data.preferred_foods ?? [],
        cookingConstraints: prefsRes.data.cooking_constraints ?? [],
        mealSchedule: prefsRes.data.meal_schedule ?? [],
      }
    : null;

  const budget: UserBudget | null = budgetRes.data
    ? {
        // Weekly-only: the migration converts stored daily/monthly
        // amounts to weekly, so the stored period is always weekly.
        budgetPeriod: 'weekly',
        amount: Number(budgetRes.data.amount ?? 0),
        currencyCode: budgetRes.data.currency_code,
        countryCode: budgetRes.data.country_code,
        city: budgetRes.data.city,
      }
    : null;

  const foodLogs: FoodLog[] = (logsRes.data ?? []).map(row => ({
    id: row.id,
    foodItemId: row.food_item_id,
    foodName: row.food_name ?? 'Food',
    consumedAt: row.consumed_at,
    mealType: row.meal_type,
    quantityGrams: Number(row.quantity_grams ?? 0),
    calories: Number(row.calories_snapshot ?? 0),
    protein: Number(row.protein_snapshot ?? 0),
    carbs: Number(row.carbs_snapshot ?? 0),
    fat: Number(row.fat_snapshot ?? 0),
  }));

  const weightLogs: WeightLog[] = (weightsRes.data ?? []).map(row => ({
    id: row.id,
    weightKg: Number(row.weight_value ?? 0),
    measuredAt: row.measured_at,
    notes: row.notes,
  }));

  const waterLogs: WaterLog[] = (waterRes.data ?? []).map(row => ({
    id: row.id,
    quantityMl: Number(row.quantity_ml ?? 0),
    consumedAt: row.consumed_at,
  }));

  const favorites = (favoritesRes.data ?? []).map(row => ({
    id: row.id,
    foodItemId: row.food_item_id,
    mealPlanItemId: row.meal_plan_item_id,
    name: row.name ?? 'Saved meal',
    calories: row.calories != null ? Number(row.calories) : undefined,
    createdAt: row.created_at,
  }));

  const groceryList: GroceryList | null = groceryRes.data
    ? {
        id: groceryRes.data.id,
        mealPlanId: groceryRes.data.meal_plan_id,
        title: groceryRes.data.title,
        status: groceryRes.data.status,
        createdAt: groceryRes.data.created_at,
        items: (groceryRes.data.grocery_list_items ?? []).map((row: Record<string, any>) => ({
          id: row.id,
          foodItemId: row.food_item_id,
          name: row.name ?? 'Item',
          quantityGrams: Number(row.quantity ?? 0),
          unit: row.unit ?? 'g',
          estimatedCost: Number(row.estimated_cost ?? 0),
          purchased: Boolean(row.purchased),
          priceStale: Boolean(row.price_stale),
          parentDishId: row.parent_dish_id ?? null,
          parentDishName: row.parent_dish_name ?? null,
          isDishParent: Boolean(row.is_dish_parent),
          costUnavailable: Boolean(row.cost_unavailable),
        })),
      }
    : null;

  return {
    profile,
    goal,
    preferences,
    budget,
    plan: planRes.data ? mapPlan(planRes.data) : null,
    foodLogs,
    weightLogs,
    waterLogs,
    favorites,
    groceryList,
  };
}

export async function generatePlan(
  userId: string,
  input: {
    profile: Profile;
    goal: UserGoal;
    preferences: UserPreferences;
    budget: UserBudget;
    targets: DailyTargets;
    foods: FoodItem[];
    startDate?: string;
  },
 ): Promise<MealPlan> {
    if (input.goal.goalType === 'loss') {
      const bmiValue = input.profile.weightKg / ((input.profile.heightCm / 100) ** 2);
      if (Number(bmiValue.toFixed(1)) <= 18.5) {
        throw new Error('errors.unsafeWeightLoss');
      }
      if (!(input.goal.targetWeightKg < input.profile.weightKg)) {
        throw new Error(TARGET_WEIGHT_LOSS_MESSAGE);
      }
      const targetBmi = input.goal.targetWeightKg / ((input.profile.heightCm / 100) ** 2);
      if (Number(targetBmi.toFixed(1)) <= 18.5) {
        throw new Error('errors.unsafeWeightLoss');
      }
    }
    if (input.goal.goalType === 'gain' && !(input.goal.targetWeightKg > input.profile.weightKg)) {
      throw new Error(TARGET_WEIGHT_GAIN_MESSAGE);
    }
    if (shouldUseLocal(userId)) {
      console.log('[api] generatePlan local', userId);
      const plan = generateLocalPlan(input);
    await updateLocalState(state => ({ ...state, plan }));
    return plan;
  }
  console.log('[api] generatePlan remote start', userId);
  const client = requireClient();
  const { data, error } = await client.functions.invoke('generate-diet-plan', {
    body: { start_date: input.startDate },
  });
  if (error) {
    console.error('[api] generatePlan remote error', error);
    throw new Error(await functionErrorMessage(error));
  }
  if (!data?.plan) {
    console.error('[api] generatePlan no plan', data);
    throw new Error(data?.error ?? 'Plan generation failed.');
  }
  console.log('[api] generatePlan remote success');
  return mapPlan(data.plan);
}

export async function replaceMeal(
  userId: string,
  plan: MealPlan,
  itemId: string,
  reason: ReplacementRequest['reason'],
  foods: FoodItem[],
  foodItemId?: string,
  preferences?: UserPreferences,
): Promise<MealPlan> {
  if (shouldUseLocal(userId)) {
    const day = plan.days.find(d => d.items.some(item => item.id === itemId));
    const item = day?.items.find(i => i.id === itemId);
    if (!day || !item) {
      throw new Error('Meal not found.');
    }
    const candidates = replacementCandidates({
      planItem: item,
      reason,
      foods,
      currencyCode: plan.currencyCode,
      preferences,
    });
    const best =
      reason === 'higher_protein'
        ? candidates.slice().sort((a, b) => b.proteinPer100g - a.proteinPer100g)[0]
        : candidates.slice().sort((a, b) => a.pricePerKg - b.pricePerKg)[0];
    const chosen = foodItemId ? candidates.find(food => food.id === foodItemId) : best;
    if (!chosen) {
      throw new Error('replace.none');
    }
    const replacement = replaceMealItem(item, chosen, reason);
    const days = plan.days.map(d =>
      d.id !== day.id
        ? d
        : {
            ...d,
            items: d.items.map(i => (i.id === itemId ? replacement : i)),
            estimatedCost:
              Math.round(
                d.items
                  .map(i => (i.id === itemId ? replacement : i))
                  .reduce((sum, i) => sum + i.estimatedCost, 0) * 10,
              ) / 10,
          },
    );
    const next = { ...plan, days };
    await updateLocalState(state => ({ ...state, plan: next }));
    return next;
  }
  const client = requireClient();
  const { data, error } = await client.functions.invoke('replace-meal', {
    body: { meal_plan_item_id: itemId, reason, food_item_id: foodItemId },
  });
  if (error) {
    throw new Error(await functionErrorMessage(error));
  }
  if (!data?.plan) {
    throw new Error(data?.error ?? 'Meal replacement failed.');
  }
  return mapPlan(data.plan);
}

export async function setMealCompleted(
  userId: string,
  plan: MealPlan,
  itemId: string,
  completed: boolean,
): Promise<MealPlan> {
  if (shouldUseLocal(userId)) {
    const next = {
      ...plan,
      days: plan.days.map(day => ({
        ...day,
        items: day.items.map(item =>
          item.id === itemId ? { ...item, completionStatus: completed } : item,
        ),
      })),
    };
    await updateLocalState(state => ({ ...state, plan: next }));
    return next;
  }
   const client = requireClient();
  const { error } = await client
    .from('meal_plan_items')
    .update({ completion_status: completed, updated_at: new Date().toISOString() })
    .eq('id', itemId);
  if (error) {
    throw new Error(error.message);
  }
  return {
    ...plan,
    days: plan.days.map(day => ({
      ...day,
      items: day.items.map(item =>
        item.id === itemId ? { ...item, completionStatus: completed } : item,
      ),
    })),
  };
}

export async function addFoodLog(
  userId: string,
  log: Omit<FoodLog, 'id'>,
): Promise<FoodLog> {
  if (shouldUseLocal(userId)) {
    const entry: FoodLog = { ...log, id: `log-${Date.now()}` };
    await updateLocalState(state => ({ ...state, foodLogs: [entry, ...state.foodLogs] }));
    return entry;
  }
  const client = requireClient();
  const { data, error } = await client
    .from('food_logs')
    .insert({
      user_id: userId,
      food_item_id: log.foodItemId,
      food_name: log.foodName,
      consumed_at: log.consumedAt,
      meal_type: log.mealType,
      quantity_grams: log.quantityGrams,
      calories_snapshot: log.calories,
      protein_snapshot: log.protein,
      carbs_snapshot: log.carbs,
      fat_snapshot: log.fat,
    })
    .select()
    .single();
  if (error || !data) {
    throw new Error(error?.message ?? 'Could not save food log.');
  }
  return { ...log, id: data.id };
}

export async function updateFoodLog(userId: string, log: FoodLog): Promise<FoodLog> {
  if (shouldUseLocal(userId)) {
    await updateLocalState(state => ({
      ...state,
      foodLogs: state.foodLogs.map(entry => (entry.id === log.id ? log : entry)),
    }));
    return log;
  }
  const client = requireClient();
  const { data, error } = await client
    .from('food_logs')
    .update({
      food_item_id: log.foodItemId,
      food_name: log.foodName,
      consumed_at: log.consumedAt,
      meal_type: log.mealType,
      quantity_grams: log.quantityGrams,
      calories_snapshot: log.calories,
      protein_snapshot: log.protein,
      carbs_snapshot: log.carbs,
      fat_snapshot: log.fat,
    })
    .eq('id', log.id)
    .eq('user_id', userId)
    .select()
    .single();
  if (error || !data) {
    throw new Error(error?.message ?? 'Could not update food log.');
  }
  return log;
}

export async function deleteFoodLog(userId: string, id: string): Promise<void> {
  if (shouldUseLocal(userId)) {
    await updateLocalState(state => ({
      ...state,
      foodLogs: state.foodLogs.filter(log => log.id !== id),
    }));
    return;
  }
  const client = requireClient();
  const { error } = await client.from('food_logs').delete().eq('id', id).eq('user_id', userId);
  if (error) {
    throw new Error(error.message);
  }
}

export async function addWater(userId: string, quantityMl: number): Promise<WaterLog> {
  const entry: WaterLog = {
    id: `water-${Date.now()}`,
    quantityMl,
    consumedAt: new Date().toISOString(),
  };
  if (shouldUseLocal(userId)) {
    await updateLocalState(state => ({ ...state, waterLogs: [entry, ...state.waterLogs] }));
    return entry;
  }
  const client = requireClient();
  const { data, error } = await client
    .from('water_logs')
    .insert({ user_id: userId, quantity_ml: quantityMl, consumed_at: entry.consumedAt })
    .select()
    .single();
  if (error || !data) {
    throw new Error(error?.message ?? 'Could not save water log.');
  }
  return { ...entry, id: data.id };
}

export async function removeLastWater(userId: string): Promise<void> {
  if (shouldUseLocal(userId)) {
    await updateLocalState(state => ({
      ...state,
      waterLogs: state.waterLogs.slice(1),
    }));
    return;
  }
  const client = requireClient();
  const { data } = await client
    .from('water_logs')
    .select('id')
    .eq('user_id', userId)
    .order('consumed_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (data?.id) {
    await client.from('water_logs').delete().eq('id', data.id);
  }
}

export async function addWeight(
  userId: string,
  weightKg: number,
  notes?: string,
): Promise<WeightLog> {
  const entry: WeightLog = {
    id: `weight-${Date.now()}`,
    weightKg,
    measuredAt: new Date().toISOString(),
    notes: notes ?? null,
  };
  if (shouldUseLocal(userId)) {
    await updateLocalState(state => ({
      ...state,
      weightLogs: [...state.weightLogs, entry],
      profile: state.profile ? { ...state.profile, weightKg } : state.profile,
    }));
    return entry;
  }
  const client = requireClient();
  const { data, error } = await client
    .from('weight_logs')
    .insert({
      user_id: userId,
      weight_value: weightKg,
      weight_unit: 'kg',
      measured_at: entry.measuredAt,
      notes: notes ?? null,
    })
    .select()
    .single();
  if (error || !data) {
    throw new Error(error?.message ?? 'Could not save weight.');
  }
  await saveProfile(userId, {
    ...(await fetchProfile(userId))!,
    weightKg,
  });
  return { ...entry, id: data.id };
}

export async function ensureInitialWeightLog(
  userId: string,
  profile: Profile | null,
  weightLogs: WeightLog[],
): Promise<WeightLog | null> {
  if (!profile || weightLogs.length > 0) {
    return null;
  }
  const weightKg = profile.weightKg;
  if (!Number.isFinite(weightKg) || weightKg < 30 || weightKg > 250) {
    return null;
  }
  try {
    return await addWeight(userId, weightKg);
  } catch {
    return null;
  }
}

export async function toggleFavorite(
  userId: string,
  params: { foodItemId?: string; mealPlanItemId?: string; name: string; calories?: number },
): Promise<void> {
  if (shouldUseLocal(userId)) {
    await updateLocalState(state => {
      const existing = state.favorites.find(
        f =>
          (params.foodItemId && f.foodItemId === params.foodItemId) ||
          (params.mealPlanItemId && f.mealPlanItemId === params.mealPlanItemId),
      );
      return {
        ...state,
        favorites: existing
          ? state.favorites.filter(f => f.id !== existing.id)
          : [
              {
                id: `fav-${Date.now()}`,
                ...params,
                createdAt: new Date().toISOString(),
              },
              ...state.favorites,
            ],
      };
    });
    return;
  }
  const client = requireClient();
  const query = client.from('user_favorites').select('id').eq('user_id', userId);
  const { data: existing } = params.foodItemId
    ? await query.eq('food_item_id', params.foodItemId).maybeSingle()
    : await query.eq('meal_plan_item_id', params.mealPlanItemId ?? '').maybeSingle();
  if (existing?.id) {
    await client.from('user_favorites').delete().eq('id', existing.id);
    return;
  }
  const { error } = await client.from('user_favorites').insert({
    user_id: userId,
    food_item_id: params.foodItemId ?? null,
    meal_plan_item_id: params.mealPlanItemId ?? null,
    name: params.name,
    calories: params.calories ?? null,
  });
  if (error) {
    throw new Error(error.message);
  }
}

export function mapGroceryItemIds(
  list: GroceryList,
  rows: Array<Record<string, any>>,
): GroceryList {
  const idByKey = new Map<string, string>();
  for (const row of rows) {
    if (typeof row?.food_item_id === 'string' && typeof row?.id === 'string') {
      idByKey.set(`${row.food_item_id}|${row.parent_dish_id ?? ''}`, row.id);
    }
  }
  return {
    ...list,
    items: list.items.map(item => ({
      ...item,
      id:
        idByKey.get(`${item.foodItemId}|${item.parentDishId ?? ''}`) ??
        idByKey.get(`${item.foodItemId}|`) ??
        item.id,
    })),
  };
}

export async function generateGroceryList(
  userId: string,
  plan: MealPlan,
  foods: FoodItem[],
): Promise<GroceryList> {
  const list = buildGroceryList(plan, foods, plan.currencyCode);
  if (shouldUseLocal(userId)) {
    await updateLocalState(state => ({ ...state, groceryList: list }));
    return list;
  }
  const client = requireClient();
  await client.from('grocery_lists').delete().eq('user_id', userId).eq('meal_plan_id', plan.id);
  const { data: inserted, error } = await client
    .from('grocery_lists')
    .insert({
      user_id: userId,
      meal_plan_id: plan.id,
      title: list.title,
      status: 'open',
    })
    .select()
    .single();
  if (error || !inserted) {
    throw new Error(error?.message ?? 'Could not create grocery list.');
  }
  const items = list.items.map(item => ({
    grocery_list_id: inserted.id,
    food_item_id: item.foodItemId,
    name: item.name,
    quantity: item.quantityGrams,
    unit: item.unit,
    estimated_cost: item.estimatedCost,
    purchased: false,
    price_stale: item.priceStale,
    parent_dish_id: item.parentDishId ?? null,
    parent_dish_name: item.parentDishName ?? null,
    is_dish_parent: Boolean(item.isDishParent),
    cost_unavailable: Boolean(item.costUnavailable),
  }));
  const { data: insertedItems, error: itemsError } = await client
    .from('grocery_list_items')
    .insert(items)
    .select('id, food_item_id, parent_dish_id');
  if (itemsError) {
    throw new Error(itemsError.message);
  }
  if (insertedItems && insertedItems.length === items.length) {
    return { ...list, id: inserted.id, items: mapGroceryItemIds(list, insertedItems).items };
  }
  const { data: refetched, error: refetchError } = await client
    .from('grocery_list_items')
    .select('id, food_item_id, parent_dish_id')
    .eq('grocery_list_id', inserted.id);
  if (refetchError || !refetched) {
    throw new Error(refetchError?.message ?? 'Could not load grocery list items.');
  }
  return { ...list, id: inserted.id, items: mapGroceryItemIds(list, refetched).items };
}

export async function setGroceryItemPurchased(
  userId: string,
  list: GroceryList,
  itemId: string,
  purchased: boolean,
): Promise<GroceryList> {
  const target = list.items.find(item => item.id === itemId);
  // Ticking a dish parent ticks all of its ingredient children too.
  const ids = new Set([itemId]);
  if (target?.isDishParent) {
    for (const child of list.items) {
      if (child.parentDishId === target.foodItemId) {
        ids.add(child.id);
      }
    }
  }
  const next = {
    ...list,
    items: list.items.map(item => (ids.has(item.id) ? { ...item, purchased } : item)),
  };
  if (shouldUseLocal(userId)) {
    await updateLocalState(state => ({ ...state, groceryList: next }));
    return next;
  }
  const client = requireClient();
  // One update per row (a parent tick updates its children too).
  for (const id of ids) {
    const { error } = await client
      .from('grocery_list_items')
      .update({ purchased, updated_at: new Date().toISOString() })
      .eq('id', id);
    if (error) {
      throw new Error(error.message);
    }
  }
  return next;
}

export async function estimateMeal(
  mealName: string,
  language?: string,
  userId?: string,
): Promise<{
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  servingGrams: number;
  source?: string;
}> {
  if (!isSupabaseConfigured || !supabase || userId === 'demo-user') {
    console.log('[api] estimateMeal fallback', mealName, userId);
    return { calories: 300, protein: 12, carbs: 35, fat: 12, servingGrams: 250, source: 'fallback' };
  }
  console.log('[api] estimateMeal remote start', mealName);
  const { data, error } = await supabase.functions.invoke('estimate-meal', {
    body: { meal_name: mealName, language },
  });
  if (error) {
    console.error('[api] estimateMeal remote error', error);
    throw new Error(await functionErrorMessage(error));
  }
  if (!data) {
    console.error('[api] estimateMeal no data');
    throw new Error('Meal estimation failed.');
  }
  console.log('[api] estimateMeal remote success', data);
  return data;
}

export async function addCustomPlanMeal(
  userId: string,
  params: {
    dayId: string;
    mealType: MealType;
    mealName: string;
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
    servingGrams: number;
  },
): Promise<MealPlanItem> {
  const item: MealPlanItem = {
    id: `custom-${Date.now()}`,
    foodItemId: '',
    foodName: params.mealName,
    mealType: params.mealType,
    quantityGrams: params.servingGrams,
    servingDescription: 'Custom meal',
    calories: params.calories,
    protein: params.protein,
    carbs: params.carbs,
    fat: params.fat,
    estimatedCost: 0,
    preparationInstructions: 'Custom meal added by user.',
    completionStatus: false,
  };
  if (shouldUseLocal(userId)) {
    await updateLocalState(state => {
      if (!state.plan) return state;
      const mealOrder = ['breakfast', 'lunch', 'dinner', 'snack'];
      const addedIndex = mealOrder.indexOf(params.mealType);
      const days = state.plan.days.map(day => {
        if (day.id !== params.dayId) return day;
        const target = day.targetCalories || 0;
        const existingAdjustable = day.items.filter(
          entry => mealOrder.indexOf(entry.mealType) > addedIndex,
        );
        const adjustableCalories = existingAdjustable.reduce((sum, entry) => sum + entry.calories, 0);
        const fixedCalories =
          day.items
            .filter(entry => mealOrder.indexOf(entry.mealType) <= addedIndex)
            .reduce((sum, entry) => sum + entry.calories, 0) + item.calories;

        let scaledItems = day.items;
        if (target > 0 && adjustableCalories > 0) {
          const remaining = target - fixedCalories;
          if (remaining > 0 && remaining < adjustableCalories) {
            const factor = Math.max(0.5, remaining / adjustableCalories);
            scaledItems = day.items.map(entry => {
              if (mealOrder.indexOf(entry.mealType) <= addedIndex) return entry;
              const grams = Math.max(20, Math.round((entry.quantityGrams * factor) / 5) * 5);
              const ratio = entry.quantityGrams > 0 ? grams / entry.quantityGrams : factor;
              return {
                ...entry,
                quantityGrams: grams,
                servingDescription: `${grams}g`,
                calories: Math.round(entry.calories * ratio),
                protein: Math.round(entry.protein * ratio * 10) / 10,
                carbs: Math.round(entry.carbs * ratio * 10) / 10,
                fat: Math.round(entry.fat * ratio * 10) / 10,
                estimatedCost: Math.round(entry.estimatedCost * ratio * 10) / 10,
              };
            });
          }
        }
        return { ...day, items: [...scaledItems, item] };
      });
      return { ...state, plan: { ...state.plan, days } };
    });
    return item;
  }
  const client = requireClient();
  const { data, error } = await client
    .from('meal_plan_items')
    .insert({
      meal_plan_day_id: params.dayId,
      food_item_id: null,
      food_name: params.mealName,
      meal_type: params.mealType,
      quantity_grams: params.servingGrams,
      serving_description: 'Custom meal',
      calories: params.calories,
      protein: params.protein,
      carbohydrates: params.carbs,
      fat: params.fat,
      estimated_cost: 0,
      preparation_instructions: 'Custom meal added by user.',
      completion_status: false,
    })
    .select()
    .single();
  if (error || !data) {
    throw new Error(error?.message ?? 'Could not add meal.');
  }
  return mapPlanItem(data);
}

export async function adjustTodayPlan(
  userId: string,
  plan: MealPlan,
  completedItemId: string,
  completed: boolean,
): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  const day = plan.days.find(d => d.items.some(item => item.id === completedItemId)) ??
    plan.days.find(d => d.planDate === today) ??
    plan.days[0];
  if (!day) return;

  const baseItems = (day as MealPlanDay & { originalItems?: MealPlanItem[] }).originalItems ?? day.items;
  const completedIds = new Set(
    day.items
      .filter(item => item.completionStatus)
      .map(item => item.id)
      .filter(id => !(id === completedItemId && !completed)),
  );
  if (completed) completedIds.add(completedItemId);
  else completedIds.delete(completedItemId);

  const completedCalories = baseItems
    .filter(item => completedIds.has(item.id))
    .reduce((sum, item) => sum + item.calories, 0);
  const uncompletedBase = baseItems.filter(item => !completedIds.has(item.id));
  const uncompletedCalories = uncompletedBase.reduce((sum, item) => sum + item.calories, 0);
  const remaining = Math.max(0, day.targetCalories - completedCalories);
  const shouldScale = uncompletedCalories > 0 && remaining < uncompletedCalories;
  const factor = shouldScale ? Math.max(0.5, remaining / uncompletedCalories) : 1;

  const scaled = baseItems.map(item => {
    if (completedIds.has(item.id)) return { ...item, completionStatus: true };
    const grams = shouldScale ? Math.max(20, Math.round((item.quantityGrams * factor) / 5) * 5) : item.quantityGrams;
    const ratio = item.quantityGrams > 0 ? grams / item.quantityGrams : factor;
    return {
      ...item,
      quantityGrams: grams,
      servingDescription: `${grams}g`,
      calories: shouldScale ? Math.round(item.calories * ratio) : item.calories,
      protein: shouldScale ? Math.round(item.protein * ratio * 10) / 10 : item.protein,
      carbs: shouldScale ? Math.round(item.carbs * ratio * 10) / 10 : item.carbs,
      fat: shouldScale ? Math.round(item.fat * ratio * 10) / 10 : item.fat,
      estimatedCost: shouldScale ? Math.round(item.estimatedCost * ratio * 10) / 10 : item.estimatedCost,
      completionStatus: false,
    };
  });

  const nextDay = { ...day, items: scaled, originalItems: baseItems } as MealPlanDay & { originalItems?: MealPlanItem[] };

  if (shouldUseLocal(userId)) {
    await updateLocalState(state => {
      if (!state.plan) return state;
      const days = state.plan.days.map(d =>
        d.id === day.id ? (nextDay as MealPlanDay) : d,
      );
      return { ...state, plan: { ...state.plan, days } };
    });
    return;
  }
  const client = requireClient();
  await Promise.all(
    scaled
      .filter(item => !completedIds.has(item.id))
      .map(item =>
        client
          .from('meal_plan_items')
          .update({
            quantity_grams: item.quantityGrams,
            calories: item.calories,
            protein: item.protein,
            carbohydrates: item.carbs,
            fat: item.fat,
            estimated_cost: item.estimatedCost,
            updated_at: new Date().toISOString(),
          })
          .eq('id', item.id),
      ),
  );
}

export async function updateSettingsSnapshot(
  userId: string,
  snapshot: AppStateSnapshot,
): Promise<void> {
  if (!shouldUseLocal(userId)) {
    return;
  }
  await updateLocalState(state => ({ ...emptyLocalState, ...state, ...snapshot }));
}

export type { LocalState, BudgetPeriod, MealType };
