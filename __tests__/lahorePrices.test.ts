const fs = require('fs') as { readFileSync(path: string, encoding: string): string };
import {
  mapPuchoPrices,
  parsePuchoPrices,
  validateFetchedPrice,
} from '../supabase/functions/_shared/lahorePrices';

// Jest runs with the project root as the working directory.
const fixture = fs.readFileSync('__tests__/fixtures/pucho-lahore-2026-12-02.html', 'utf8');

describe('Pucho Lahore price parser (saved 2026-12-02 fixture)', () => {
  it('parses all 17 listed items with prices and units', () => {
    const parsed = parsePuchoPrices(fixture);
    expect(parsed).toHaveLength(17);
    const byName = new Map(parsed.map(row => [row.name, row]));
    expect(byName.get('Tomato')).toEqual({ name: 'Tomato', price: 105, unit: '1 kg' });
    expect(byName.get('Chicken')).toEqual({ name: 'Chicken', price: 606, unit: '1 kg' });
    expect(byName.get('Onion')).toEqual({ name: 'Onion', price: 110, unit: '1 kg' });
    expect(byName.get('Potato')).toEqual({ name: 'Potato', price: 42, unit: '1 kg' });
    expect(byName.get('Eggs')).toEqual({ name: 'Eggs', price: 316, unit: '1 kg' });
    expect(byName.get('Atta 10 kg')).toEqual({ name: 'Atta 10 kg', price: 1275, unit: '10 kg Bag' });
  });

  it('maps page names to NutriFit foods with correct units', () => {
    const { upserts, unmapped } = mapPuchoPrices(parsePuchoPrices(fixture));
    const byFood = new Map(upserts.map(row => [row.foodItemId, row]));
    expect(byFood.get('tomato')).toEqual(
      expect.objectContaining({ priceAmount: 105, quantityAmount: 1000, quantityUnit: 'g', pricePerKg: 105 }),
    );
    expect(byFood.get('raw-chicken')).toEqual(
      expect.objectContaining({ priceAmount: 606, pricePerKg: 606 }),
    );
    // Atta is priced per 10 kg bag: Rs 1,275 -> Rs 127.5/kg.
    expect(byFood.get('wheat-flour')).toEqual(
      expect.objectContaining({ priceAmount: 1275, quantityAmount: 10, quantityUnit: 'kg', pricePerKg: 127.5 }),
    );
    // Pucho lists eggs per kg, but the number is the per-dozen rate
    // (official Lahore farm eggs were Rs 315/dozen the same day).
    expect(byFood.get('raw-egg')).toEqual(
      expect.objectContaining({ priceAmount: 316, quantityAmount: 12, quantityUnit: 'dozen' }),
    );
    expect(byFood.get('raw-egg')?.pricePerKg).toBeCloseTo(526.67, 2);
    // Melon and kaddu (pumpkin) are not in the catalogue: skipped, logged.
    expect(unmapped).toEqual(expect.arrayContaining(['Melon', 'Kaddu']));
    expect(upserts).toHaveLength(15);
  });

  it('rejects a price change of more than 50% vs last week', () => {
    expect(validateFetchedPrice(105, 100)).toEqual({ ok: true });
    expect(validateFetchedPrice(149, 100)).toEqual({ ok: true });
    const held = validateFetchedPrice(160, 100);
    expect(held.ok).toBe(false);
    if (!held.ok) {
      expect(held.reason).toMatch(/60%/);
    }
    const dropped = validateFetchedPrice(40, 100);
    expect(dropped.ok).toBe(false);
  });

  it('rejects zero or negative prices, and accepts a first price with no history', () => {
    expect(validateFetchedPrice(0, 100).ok).toBe(false);
    expect(validateFetchedPrice(-5, 100).ok).toBe(false);
    expect(validateFetchedPrice(105, null)).toEqual({ ok: true });
  });
});
