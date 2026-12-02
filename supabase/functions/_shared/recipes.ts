// Server mirror of src/constants/recipes.ts. Keep the recipe data in sync
// with the client copy. A cooked dish has NO price of its own — its cost
// is the sum of its ingredients' costs (see dishCost).

import type { FoodItem } from './types.ts';
import { foodCost, isPriceStale } from './nutrition.ts';

/**
 * Recipes: raw grams of each ingredient per 100g of cooked dish.
 *
 * A cooked dish has NO price of its own. Its cost is the sum of its
 * ingredients' costs, and the grocery list shows the dish on top with its
 * ingredients below it. Quantities are standard home-cooking estimates
 * (labelled as estimates, not measured recipes) — the shape of the data
 * matters: one dish, its raw ingredients, and nothing else.
 *
 * Foods not listed here are simple foods (fruit, milk, dahi, nuts, oil,
 * ghee, sugar, tofu, paneer, cucumber, boiled egg): they ARE the
 * ingredient, 100g per 100g. A food with neither a recipe nor a
 * self-ingredient entry has no known cost — callers must NOT fall back
 * to its old ready-made pricePerKg.
 */
export interface RecipeIngredient {
  foodItemId: string;
  gramsPer100g: number;
}

export const RECIPES: Record<string, RecipeIngredient[]> = {
  roti: [
    { foodItemId: 'wheat-flour', gramsPer100g: 85 },
    { foodItemId: 'cooking-oil', gramsPer100g: 5 },
    { foodItemId: 'salt', gramsPer100g: 1 },
  ],
  chapati: [
    { foodItemId: 'wheat-flour', gramsPer100g: 85 },
    { foodItemId: 'cooking-oil', gramsPer100g: 5 },
    { foodItemId: 'salt', gramsPer100g: 1 },
  ],
  'boiled-rice': [
    { foodItemId: 'raw-basmati-rice', gramsPer100g: 35 },
    { foodItemId: 'salt', gramsPer100g: 1 },
  ],
  'brown-rice': [
    { foodItemId: 'raw-brown-rice', gramsPer100g: 35 },
    { foodItemId: 'salt', gramsPer100g: 1 },
  ],
  'daal-masoor': [
    { foodItemId: 'raw-masoor-daal', gramsPer100g: 30 },
    { foodItemId: 'onion', gramsPer100g: 10 },
    { foodItemId: 'tomato', gramsPer100g: 10 },
    { foodItemId: 'cooking-oil', gramsPer100g: 3 },
    { foodItemId: 'garlic', gramsPer100g: 2 },
    { foodItemId: 'ginger', gramsPer100g: 1 },
    { foodItemId: 'salt', gramsPer100g: 1 },
  ],
  'daal-chana': [
    { foodItemId: 'raw-chana-daal', gramsPer100g: 30 },
    { foodItemId: 'onion', gramsPer100g: 10 },
    { foodItemId: 'tomato', gramsPer100g: 10 },
    { foodItemId: 'cooking-oil', gramsPer100g: 3 },
    { foodItemId: 'garlic', gramsPer100g: 2 },
    { foodItemId: 'salt', gramsPer100g: 1 },
  ],
  'chana-curry': [
    { foodItemId: 'raw-chana', gramsPer100g: 30 },
    { foodItemId: 'onion', gramsPer100g: 12 },
    { foodItemId: 'tomato', gramsPer100g: 12 },
    { foodItemId: 'cooking-oil', gramsPer100g: 4 },
    { foodItemId: 'garlic', gramsPer100g: 2 },
    { foodItemId: 'ginger', gramsPer100g: 2 },
    { foodItemId: 'salt', gramsPer100g: 1 },
  ],
  rajma: [
    { foodItemId: 'raw-rajma', gramsPer100g: 30 },
    { foodItemId: 'onion', gramsPer100g: 12 },
    { foodItemId: 'tomato', gramsPer100g: 12 },
    { foodItemId: 'cooking-oil', gramsPer100g: 4 },
    { foodItemId: 'garlic', gramsPer100g: 2 },
    { foodItemId: 'salt', gramsPer100g: 1 },
  ],
  'moong-daall': [
    { foodItemId: 'raw-moong-daal', gramsPer100g: 30 },
    { foodItemId: 'onion', gramsPer100g: 8 },
    { foodItemId: 'tomato', gramsPer100g: 8 },
    { foodItemId: 'cooking-oil', gramsPer100g: 3 },
    { foodItemId: 'garlic', gramsPer100g: 2 },
    { foodItemId: 'salt', gramsPer100g: 1 },
  ],
  'chicken-curry': [
    { foodItemId: 'raw-chicken', gramsPer100g: 45 },
    { foodItemId: 'onion', gramsPer100g: 15 },
    { foodItemId: 'tomato', gramsPer100g: 15 },
    { foodItemId: 'cooking-oil', gramsPer100g: 5 },
    { foodItemId: 'garlic', gramsPer100g: 3 },
    { foodItemId: 'ginger', gramsPer100g: 3 },
    { foodItemId: 'dahi', gramsPer100g: 5 },
    { foodItemId: 'salt', gramsPer100g: 1 },
  ],
  'grilled-chicken': [
    { foodItemId: 'raw-chicken', gramsPer100g: 90 },
    { foodItemId: 'dahi', gramsPer100g: 5 },
    { foodItemId: 'cooking-oil', gramsPer100g: 2 },
    { foodItemId: 'lemon', gramsPer100g: 2 },
    { foodItemId: 'salt', gramsPer100g: 1 },
  ],
  'fish-curry': [
    { foodItemId: 'raw-fish', gramsPer100g: 50 },
    { foodItemId: 'onion', gramsPer100g: 12 },
    { foodItemId: 'tomato', gramsPer100g: 12 },
    { foodItemId: 'cooking-oil', gramsPer100g: 4 },
    { foodItemId: 'garlic', gramsPer100g: 2 },
    { foodItemId: 'ginger', gramsPer100g: 2 },
    { foodItemId: 'salt', gramsPer100g: 1 },
  ],
  'egg-omelette': [
    { foodItemId: 'raw-egg', gramsPer100g: 70 },
    { foodItemId: 'onion', gramsPer100g: 10 },
    { foodItemId: 'tomato', gramsPer100g: 10 },
    { foodItemId: 'cooking-oil', gramsPer100g: 3 },
    { foodItemId: 'green-chilli', gramsPer100g: 2 },
    { foodItemId: 'salt', gramsPer100g: 1 },
  ],
  'boiled-egg': [{ foodItemId: 'raw-egg', gramsPer100g: 100 }],
  'aloo-sabzi': [
    { foodItemId: 'potato', gramsPer100g: 60 },
    { foodItemId: 'onion', gramsPer100g: 12 },
    { foodItemId: 'tomato', gramsPer100g: 12 },
    { foodItemId: 'cooking-oil', gramsPer100g: 4 },
    { foodItemId: 'garlic', gramsPer100g: 2 },
    { foodItemId: 'ginger', gramsPer100g: 2 },
    { foodItemId: 'salt', gramsPer100g: 1 },
  ],
  'palak-saag': [
    { foodItemId: 'raw-spinach', gramsPer100g: 70 },
    { foodItemId: 'onion', gramsPer100g: 10 },
    { foodItemId: 'tomato', gramsPer100g: 10 },
    { foodItemId: 'cooking-oil', gramsPer100g: 3 },
    { foodItemId: 'garlic', gramsPer100g: 2 },
    { foodItemId: 'salt', gramsPer100g: 1 },
  ],
  'bhindi-sabzi': [
    { foodItemId: 'raw-bhindi', gramsPer100g: 65 },
    { foodItemId: 'onion', gramsPer100g: 12 },
    { foodItemId: 'tomato', gramsPer100g: 10 },
    { foodItemId: 'cooking-oil', gramsPer100g: 4 },
    { foodItemId: 'garlic', gramsPer100g: 2 },
    { foodItemId: 'salt', gramsPer100g: 1 },
  ],
  'mix-vegetable': [
    { foodItemId: 'potato', gramsPer100g: 25 },
    { foodItemId: 'raw-carrot', gramsPer100g: 20 },
    { foodItemId: 'raw-peas', gramsPer100g: 15 },
    { foodItemId: 'onion', gramsPer100g: 10 },
    { foodItemId: 'tomato', gramsPer100g: 10 },
    { foodItemId: 'cooking-oil', gramsPer100g: 3 },
    { foodItemId: 'salt', gramsPer100g: 1 },
  ],
  salad: [
    { foodItemId: 'cucumber', gramsPer100g: 40 },
    { foodItemId: 'tomato', gramsPer100g: 25 },
    { foodItemId: 'onion', gramsPer100g: 20 },
    { foodItemId: 'lemon', gramsPer100g: 5 },
    { foodItemId: 'salt', gramsPer100g: 1 },
  ],
  oats: [
    { foodItemId: 'raw-oats', gramsPer100g: 60 },
    { foodItemId: 'milk', gramsPer100g: 30 },
    { foodItemId: 'sugar', gramsPer100g: 2 },
  ],
  'besan-chilla': [
    { foodItemId: 'besan', gramsPer100g: 50 },
    { foodItemId: 'onion', gramsPer100g: 10 },
    { foodItemId: 'tomato', gramsPer100g: 8 },
    { foodItemId: 'cooking-oil', gramsPer100g: 3 },
    { foodItemId: 'green-chilli', gramsPer100g: 2 },
    { foodItemId: 'salt', gramsPer100g: 1 },
  ],
  poha: [
    { foodItemId: 'raw-poha', gramsPer100g: 45 },
    { foodItemId: 'onion', gramsPer100g: 10 },
    { foodItemId: 'raw-peas', gramsPer100g: 5 },
    { foodItemId: 'cooking-oil', gramsPer100g: 3 },
    { foodItemId: 'lemon', gramsPer100g: 2 },
    { foodItemId: 'salt', gramsPer100g: 1 },
  ],
  idli: [
    { foodItemId: 'raw-basmati-rice', gramsPer100g: 30 },
    { foodItemId: 'raw-urad-daal', gramsPer100g: 15 },
    { foodItemId: 'salt', gramsPer100g: 1 },
  ],
  sambar: [
    { foodItemId: 'raw-toor-daal', gramsPer100g: 25 },
    { foodItemId: 'tomato', gramsPer100g: 15 },
    { foodItemId: 'onion', gramsPer100g: 10 },
    { foodItemId: 'cooking-oil', gramsPer100g: 2 },
    { foodItemId: 'garlic', gramsPer100g: 2 },
    { foodItemId: 'salt', gramsPer100g: 1 },
  ],
  dosa: [
    { foodItemId: 'raw-basmati-rice', gramsPer100g: 35 },
    { foodItemId: 'raw-urad-daal', gramsPer100g: 12 },
    { foodItemId: 'cooking-oil', gramsPer100g: 3 },
    { foodItemId: 'salt', gramsPer100g: 1 },
  ],
  khichdi: [
    { foodItemId: 'raw-basmati-rice', gramsPer100g: 25 },
    { foodItemId: 'raw-moong-daal', gramsPer100g: 20 },
    { foodItemId: 'onion', gramsPer100g: 5 },
    { foodItemId: 'cooking-oil', gramsPer100g: 2 },
    { foodItemId: 'salt', gramsPer100g: 1 },
  ],
  'chicken-biryani': [
    { foodItemId: 'raw-basmati-rice', gramsPer100g: 35 },
    { foodItemId: 'raw-chicken', gramsPer100g: 30 },
    { foodItemId: 'onion', gramsPer100g: 10 },
    { foodItemId: 'tomato', gramsPer100g: 5 },
    { foodItemId: 'cooking-oil', gramsPer100g: 5 },
    { foodItemId: 'dahi', gramsPer100g: 5 },
    { foodItemId: 'biryani-masala', gramsPer100g: 2 },
    { foodItemId: 'lemon', gramsPer100g: 1 },
    { foodItemId: 'salt', gramsPer100g: 1 },
  ],
  pulao: [
    { foodItemId: 'raw-basmati-rice', gramsPer100g: 40 },
    { foodItemId: 'potato', gramsPer100g: 10 },
    { foodItemId: 'raw-carrot', gramsPer100g: 10 },
    { foodItemId: 'onion', gramsPer100g: 8 },
    { foodItemId: 'cooking-oil', gramsPer100g: 4 },
    { foodItemId: 'raw-peas', gramsPer100g: 5 },
    { foodItemId: 'salt', gramsPer100g: 1 },
  ],
  paratha: [
    { foodItemId: 'wheat-flour', gramsPer100g: 70 },
    { foodItemId: 'cooking-oil', gramsPer100g: 8 },
    { foodItemId: 'salt', gramsPer100g: 1 },
  ],
  chai: [
    { foodItemId: 'milk', gramsPer100g: 70 },
    { foodItemId: 'sugar', gramsPer100g: 3 },
    { foodItemId: 'tea-leaves', gramsPer100g: 2 },
  ],
  lassi: [
    { foodItemId: 'dahi', gramsPer100g: 70 },
    { foodItemId: 'milk', gramsPer100g: 20 },
    { foodItemId: 'sugar', gramsPer100g: 2 },
    { foodItemId: 'salt', gramsPer100g: 1 },
  ],
  keema: [
    { foodItemId: 'raw-chicken', gramsPer100g: 55 },
    { foodItemId: 'onion', gramsPer100g: 15 },
    { foodItemId: 'tomato', gramsPer100g: 15 },
    { foodItemId: 'cooking-oil', gramsPer100g: 5 },
    { foodItemId: 'garlic', gramsPer100g: 3 },
    { foodItemId: 'ginger', gramsPer100g: 3 },
    { foodItemId: 'salt', gramsPer100g: 1 },
  ],
  'beef-curry': [
    { foodItemId: 'raw-beef', gramsPer100g: 45 },
    { foodItemId: 'onion', gramsPer100g: 15 },
    { foodItemId: 'tomato', gramsPer100g: 15 },
    { foodItemId: 'cooking-oil', gramsPer100g: 5 },
    { foodItemId: 'garlic', gramsPer100g: 3 },
    { foodItemId: 'ginger', gramsPer100g: 3 },
    { foodItemId: 'salt', gramsPer100g: 1 },
  ],
};

/** Foods that are bought and eaten as they are — the ingredient is itself. */
export const SELF_INGREDIENT_IDS = new Set([
  'dahi',
  'milk',
  'paneer',
  'banana',
  'apple',
  'orange',
  'guava',
  'cucumber',
  'peanuts',
  'almonds',
  'dates',
  'cooking-oil',
  'ghee',
  'sugar',
  'tofu',
]);

/** Canonical catalogue name, e.g. 'apple'. In Supabase mode food.id is a
 * UUID and the recipes are keyed by canonical name, so every recipe
 * lookup must go through this — looking a UUID up in RECIPES finds
 * nothing and every dish ends up with "price unavailable". In demo
 * mode id and canonical name are the same, so this is a no-op there. */
export function foodCanonicalId(food: FoodItem): string {
  return food.canonicalName?.trim() ? food.canonicalName.trim() : food.id;
}

export function isIngredientFood(food: FoodItem): boolean {
  return food.category === 'Ingredient' || SELF_INGREDIENT_IDS.has(foodCanonicalId(food));
}

/** Recipe for a dish, or the food itself for simple foods. Null = no recipe. */
export function getRecipeFor(food: FoodItem): RecipeIngredient[] | null {
  const key = foodCanonicalId(food);
  const recipe = RECIPES[key];
  if (recipe) {
    return recipe;
  }
  if (isIngredientFood(food)) {
    return [{ foodItemId: key, gramsPer100g: 100 }];
  }
  return null;
}

export interface ExpandedIngredient {
  ingredient: FoodItem;
  grams: number;
  cost: number;
  priceStale: boolean;
}

/**
 * Expand a dish portion into its raw ingredients. Returns null when the
 * dish has no recipe at all — callers must show "price unavailable" and
 * must never fall back to the dish's old ready-made pricePerKg.
 */
export function expandDishToIngredients(
  food: FoodItem,
  grams: number,
  foods: FoodItem[],
): ExpandedIngredient[] | null {
  const recipe = getRecipeFor(food);
  if (!recipe) {
    return null;
  }
  // Recipe entries are canonical names ('raw-egg', 'apple'); the
  // catalogue is keyed by UUID in Supabase mode, so resolve by
  // canonical name first and fall back to the raw id (demo mode).
  const foodByCanonical = new Map(foods.map(f => [foodCanonicalId(f), f]));
  const foodById = new Map(foods.map(f => [f.id, f]));
  const expanded: ExpandedIngredient[] = [];
  for (const entry of recipe) {
    const ingredient = foodByCanonical.get(entry.foodItemId) ?? foodById.get(entry.foodItemId);
    if (!ingredient) {
      return null;
    }
    const ingredientGrams = Math.round(((grams * entry.gramsPer100g) / 100) * 10) / 10;
    expanded.push({
      ingredient,
      grams: ingredientGrams,
      cost: foodCost(ingredient, ingredientGrams),
      priceStale: isPriceStale(ingredient),
    });
  }
  return expanded;
}

/**
 * Cost of a dish portion from its ingredients only. `unavailable` is true
 * when any ingredient is missing or the dish has no recipe.
 */
export function dishCost(
  food: FoodItem,
  grams: number,
  foods: FoodItem[],
): { cost: number; unavailable: boolean } {
  const expanded = expandDishToIngredients(food, grams, foods);
  if (!expanded) {
    return { cost: 0, unavailable: true };
  }
  const cost = Math.round(expanded.reduce((sum, e) => sum + e.cost, 0) * 10) / 10;
  return { cost, unavailable: false };
}
