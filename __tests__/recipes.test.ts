import { getSeedFoods } from '../src/constants/foodSeed';
import {
  dishCost,
  expandDishToIngredients,
  getRecipeFor,
} from '../src/constants/recipes';
import { buildGroceryList, groceryTotals } from '../src/utils/plan';
import type { FoodItem, MealPlan, MealPlanDay } from '../src/types';

const foods = getSeedFoods('PK', 'Lahore');
const byId = new Map(foods.map(f => [f.id, f]));
const food = (id: string): FoodItem => {
  const item = byId.get(id);
  if (!item) {
    throw new Error(`missing seed food ${id}`);
  }
  return item;
};

describe('recipes: cooked dishes have no price of their own', () => {
  it('every cookable food in the catalogue has a recipe', () => {
    const withoutRecipe = foods.filter(f => f.mealTypes.length > 0 && getRecipeFor(f) === null);
    expect(withoutRecipe).toEqual([]);
  });

  it('every recipe ingredient exists in the catalogue', () => {
    for (const dish of foods) {
      const recipe = getRecipeFor(dish);
      if (!recipe) {
        continue;
      }
      for (const entry of recipe) {
        expect(byId.has(entry.foodItemId)).toBe(true);
      }
    }
  });

  it('prices chicken biryani from its ingredients only', () => {
    const biryani = food('chicken-biryani');
    const expanded = expandDishToIngredients(biryani, 250, foods);
    expect(expanded).not.toBeNull();
    expect(expanded!.some(e => e.ingredient.id === 'raw-basmati-rice')).toBe(true);
    expect(expanded!.some(e => e.ingredient.id === 'raw-chicken')).toBe(true);
    const { cost, unavailable } = dishCost(biryani, 250, foods);
    expect(unavailable).toBe(false);
    expect(cost).toBeGreaterThan(0);
    // Never the old ready-made dish price (Rs 500/kg -> Rs 125 for 250g).
    expect(cost).not.toBe(125);
    expect(cost).toBeCloseTo(
      expanded!.reduce((sum, e) => sum + e.cost, 0),
      2,
    );
  });

  it('marks the cost unavailable instead of falling back to the dish price', () => {
    const biryani = food('chicken-biryani');
    // No catalogue at all: no ingredient can be priced.
    expect(dishCost(biryani, 250, [])).toEqual({ cost: 0, unavailable: true });
    expect(expandDishToIngredients(biryani, 250, [])).toBeNull();
  });

  it('builds a grocery list with the dish on top (no price) and ingredients below', () => {
    const day: MealPlanDay = {
      id: 'day-1',
      planDate: '2026-12-07',
      targetCalories: 2000,
      estimatedCost: 0,
      currencyCode: 'PKR',
      items: [
        {
          id: 'item-1',
          foodItemId: 'chicken-biryani',
          foodName: 'Chicken biryani',
          mealType: 'lunch',
          quantityGrams: 250,
          servingDescription: '250g',
          calories: 400,
          protein: 20,
          carbs: 50,
          fat: 12,
          estimatedCost: 0,
          preparationInstructions: '',
          completionStatus: false,
        },
      ],
    };
    const plan: MealPlan = {
      id: 'plan-1',
      title: 'Test plan',
      startDate: '2026-12-07',
      endDate: '2026-12-13',
      goalSnapshot: { goalType: 'maintain', targetWeightKg: 70, activityLevel: 'moderate', goalMode: 'standard' },
      budgetSnapshot: { budgetPeriod: 'daily', amount: 800, currencyCode: 'PKR', countryCode: 'PK', city: 'Lahore' },
      currencyCode: 'PKR' as const,
      status: 'active' as const,
      days: [day],
      createdAt: '2026-12-07',
    };
    const list = buildGroceryList(plan, foods, 'PKR');
    const parent = list.items.find(i => i.isDishParent);
    expect(parent).toBeDefined();
    expect(parent?.foodItemId).toBe('chicken-biryani');
    expect(parent?.estimatedCost).toBe(0);
    expect(parent?.name).toBe('Chicken biryani');
    const children = list.items.filter(i => i.parentDishId === 'chicken-biryani');
    expect(children.length).toBeGreaterThan(0);
    expect(children.every(c => c.parentDishName === 'Chicken biryani')).toBe(true);
    expect(children.every(c => c.estimatedCost > 0)).toBe(true);
    expect(children.every(c => c.foodItemId !== 'chicken-biryani')).toBe(true);

    // Totals sum child ingredient costs only — the parent adds nothing.
    const totals = groceryTotals(list.items);
    const childrenSum = children.reduce((sum, c) => sum + c.estimatedCost, 0);
    expect(totals.estimate).toBeCloseTo(childrenSum, 2);
    expect(totals.estimate).toBeGreaterThan(0);
  });
});
