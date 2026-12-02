import { CITIES, CURRENCY_BY_COUNTRY } from '../src/constants/options';
import { getSeedFoods, SEED_FOOD_COUNT } from '../src/constants/foodSeed';
import { pakistanAveragePrice, priceForCity } from '../src/utils/budget';

const PAKISTAN_CITIES = ['Karachi', 'Lahore', 'Islamabad', 'Rawalpindi', 'Faisalabad', 'Multan', 'Peshawar', 'Quetta'];

describe('Pakistan-only catalogue', () => {
  it('lists only the 8 Pakistani cities, with Lahore as the main city', () => {
    expect(CITIES).toEqual({ PK: PAKISTAN_CITIES });
    expect(Object.keys(CITIES)).toEqual(['PK']);
    expect(CURRENCY_BY_COUNTRY).toEqual({ PK: 'PKR' });
  });

  it('prices every seed food in PKR with no INR anywhere', () => {
    const foods = getSeedFoods('PK', 'Lahore');
    expect(foods).toHaveLength(SEED_FOOD_COUNT);
    expect(SEED_FOOD_COUNT).toBeGreaterThanOrEqual(79);
    for (const food of foods) {
      expect(food.currencyCode).toBe('PKR');
      expect(food.nameHi).toBeNull();
    }
  });

  it('falls back to PK/Lahore for a legacy India profile instead of crashing', () => {
    const foods = getSeedFoods('IN' as never, 'Delhi');
    expect(foods.length).toBeGreaterThan(0);
    expect(foods[0]?.currencyCode).toBe('PKR');
  });

  it('derives other cities from Lahore prices', () => {
    // Raw basmati rice: Lahore Rs 280/kg.
    expect(priceForCity(280, 'Lahore')).toBe(280);
    expect(priceForCity(280, 'Karachi')).toBe(288);
    expect(priceForCity(280, 'Islamabad')).toBe(298.7);
    expect(priceForCity(280, 'Multan')).toBe(256);
    const lahoreFoods = getSeedFoods('PK', 'Lahore');
    const karachiFoods = getSeedFoods('PK', 'Karachi');
    const lahoreRice = lahoreFoods.find(f => f.id === 'raw-basmati-rice');
    const karachiRice = karachiFoods.find(f => f.id === 'raw-basmati-rice');
    expect(lahoreRice?.pricePerKg).toBe(280);
    expect(karachiRice?.pricePerKg).toBe(288);
  });

  it('computes the Pakistan average price across all 8 cities', () => {
    // Mean city factor 1.0275 / Lahore 1.05 -> 274 for a Rs 280 Lahore price.
    expect(pakistanAveragePrice(280)).toBe(274);
    expect(pakistanAveragePrice(105)).toBe(102.8);
  });
});
