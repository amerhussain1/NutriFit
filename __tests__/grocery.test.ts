import { getSeedFoods } from '../src/constants/foodSeed';
import {
  ensureInitialWeightLog,
  generateGroceryList,
  setGroceryItemPurchased,
} from '../src/services/data/api';
import { supabase } from '../src/services/supabase/client';
import { generateLocalPlan, buildGroceryList, groceryTotals } from '../src/utils/plan';
import { calculateDailyTargets } from '../src/utils/nutrition';
import type {
  GroceryList,
  Profile,
  UserBudget,
  UserGoal,
  UserPreferences,
} from '../src/types';

jest.mock('../src/config/env', () => ({
  ENV: {
    supabaseUrl: 'https://example.supabase.co',
    supabasePublishableKey: 'a-very-long-publishable-key-1234567890',
    googleWebClientId: '',
    geminiModel: 'gemini-3.5-flash-lite',
  },
  isSupabaseConfigured: true,
  isGoogleConfigured: false,
}));

jest.mock('../src/services/supabase/client', () => ({
  supabase: { from: jest.fn() },
}));

const mockSupabase = supabase as unknown as { from: jest.Mock };

function makeBuilder(result: { data: unknown; error: unknown }) {
  const builder: any = {
    eq: jest.fn(() => builder),
    order: jest.fn(() => builder),
    limit: jest.fn(() => builder),
    delete: jest.fn(() => builder),
    update: jest.fn(() => builder),
    insert: jest.fn(() => builder),
    select: jest.fn(() => builder),
    single: jest.fn(() => Promise.resolve(result)),
    then: (resolve: any, reject: any) => Promise.resolve(result).then(resolve, reject),
  };
  return builder;
}

const profile: Profile = {
  id: 'user-1',
  fullName: 'Ayesha Khan',
  dateOfBirth: '1995-05-10',
  sex: 'female',
  heightCm: 165,
  weightKg: 65,
  countryCode: 'PK',
  city: 'Karachi',
  language: 'en',
  units: 'metric',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

const goal: UserGoal = {
  goalType: 'maintain',
  targetWeightKg: 65,
  activityLevel: 'moderate',
};

const preferences: UserPreferences = {
  dietType: 'non_vegetarian',
  allergies: [],
  excludedIngredients: [],
  dislikedFoods: [],
  preferredFoods: [],
  cookingConstraints: [],
  mealSchedule: [],
};

const budget: UserBudget = {
  budgetPeriod: 'weekly',
  amount: 5000,
  currencyCode: 'PKR',
  countryCode: 'PK',
  city: 'Karachi',
};

const foods = getSeedFoods('PK', 'Karachi');
const targets = calculateDailyTargets(profile, goal);

function buildPlan() {
  return generateLocalPlan({
    profile,
    goal,
    preferences,
    budget,
    targets,
    foods,
    startDate: '2026-11-06',
  });
}

describe('grocery list database ids', () => {
  const builders: any[] = [];
  let queuedResults: Array<{ data: unknown; error: unknown }>;

  beforeEach(() => {
    builders.length = 0;
    queuedResults = [];
    mockSupabase.from.mockReset();
    mockSupabase.from.mockImplementation(() => {
      const result = queuedResults.shift() ?? { data: null, error: null };
      const builder = makeBuilder(result);
      builders.push(builder);
      return builder;
    });
  });

  it('returns the database ids from the items insert, not local ids', async () => {
    const plan = buildPlan();
    const localList = buildGroceryList(plan, foods, plan.currencyCode);
    const rows = localList.items.map((item, index) => ({
      id: `db-row-${index + 1}`,
      food_item_id: item.foodItemId,
    }));
    queuedResults = [
      { data: null, error: null },
      { data: { id: 'db-list-1' }, error: null },
      { data: rows, error: null },
    ];
    const list = await generateGroceryList('user-1', plan, foods);
    expect(list.id).toBe('db-list-1');
    expect(list.items.length).toBe(localList.items.length);
    expect(list.items.length).toBeGreaterThan(0);
    const idByFood = new Map(rows.map(row => [row.food_item_id, row.id]));
    expect(list.items.every(item => item.id === idByFood.get(item.foodItemId))).toBe(true);
    expect(list.items.every(item => !item.id.startsWith('grocery-'))).toBe(true);
  });

  it('falls back to re-fetching rows and maps by food item when the insert returns no ids', async () => {
    const plan = buildPlan();
    const localList = buildGroceryList(plan, foods, plan.currencyCode);
    const rows = [...localList.items]
      .reverse()
      .map((item, index) => ({ id: `db-row-${index + 1}`, food_item_id: item.foodItemId }));
    queuedResults = [
      { data: null, error: null },
      { data: { id: 'db-list-2' }, error: null },
      { data: [], error: null },
      { data: rows, error: null },
    ];
    const list = await generateGroceryList('user-1', plan, foods);
    expect(list.id).toBe('db-list-2');
    const idByFood = new Map(rows.map(row => [row.food_item_id, row.id]));
    expect(list.items.every(item => item.id === idByFood.get(item.foodItemId))).toBe(true);
  });

  it('toggles purchased with the database id, not a local id', async () => {
    const list: GroceryList = {
      id: 'db-list-1',
      mealPlanId: 'plan-1',
      title: 'Weekly grocery list',
      status: 'open',
      createdAt: new Date().toISOString(),
      items: [
        {
          id: 'db-daal',
          foodItemId: 'daal',
          name: 'Daal',
          quantityGrams: 500,
          unit: 'g',
          estimatedCost: 100,
          purchased: false,
          priceStale: false,
        },
      ],
    };
    queuedResults = [{ data: null, error: null }];
    const updated = await setGroceryItemPurchased('user-1', list, 'db-daal', true);
    expect(updated.items[0].purchased).toBe(true);
    expect(builders[0].eq).toHaveBeenCalledWith('id', 'db-daal');
  });
});

describe('groceryTotals', () => {
  it('splits the estimate into purchased and remaining', () => {
    const totals = groceryTotals([
      {
        id: 'a',
        foodItemId: 'daal',
        name: 'Daal',
        quantityGrams: 500,
        unit: 'g',
        estimatedCost: 100,
        purchased: true,
        priceStale: false,
      },
      {
        id: 'b',
        foodItemId: 'rice',
        name: 'Rice',
        quantityGrams: 1000,
        unit: 'g',
        estimatedCost: 250.5,
        purchased: false,
        priceStale: false,
      },
    ]);
    expect(totals).toEqual({ estimate: 350.5, purchasedTotal: 100, remainingTotal: 250.5 });
  });

  it('is zero remaining when everything is purchased', () => {
    const totals = groceryTotals([
      {
        id: 'a',
        foodItemId: 'daal',
        name: 'Daal',
        quantityGrams: 500,
        unit: 'g',
        estimatedCost: 100,
        purchased: true,
        priceStale: false,
      },
    ]);
    expect(totals).toEqual({ estimate: 100, purchasedTotal: 100, remainingTotal: 0 });
  });
});

describe('ensureInitialWeightLog', () => {
  it('seeds one entry from the profile weight, and never a second one', async () => {
    const first = await ensureInitialWeightLog('demo-user', profile, []);
    expect(first).not.toBeNull();
    expect(first!.weightKg).toBe(65);
    const second = await ensureInitialWeightLog('demo-user', profile, first ? [first] : []);
    expect(second).toBeNull();
  });

  it('returns null when there are already weight logs', async () => {
    const existing = await ensureInitialWeightLog('demo-user', profile, []);
    expect(
      await ensureInitialWeightLog('demo-user', profile, existing ? [existing] : []),
    ).toBeNull();
  });

  it('returns null for a missing profile or an out-of-range weight', async () => {
    expect(await ensureInitialWeightLog('demo-user', null, [])).toBeNull();
    expect(
      await ensureInitialWeightLog('demo-user', { ...profile, weightKg: 500 }, []),
    ).toBeNull();
    expect(
      await ensureInitialWeightLog('demo-user', { ...profile, weightKg: 0 }, []),
    ).toBeNull();
  });
});
