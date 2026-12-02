import { fetchFoods, isAdmin, updateFoodPrice } from '../src/services/data/api';
import type { Profile } from '../src/types';

const lahoreProfile = {
  countryCode: 'PK',
  city: 'Lahore',
} as Profile;

describe('admin price editing (demo mode)', () => {
  it('never treats a demo user as admin', async () => {
    await expect(isAdmin('demo-user')).resolves.toBe(false);
  });

  it('lets the admin editor change a local price and shows it immediately', async () => {
    const before = await fetchFoods(lahoreProfile);
    const tomato = before.find(f => f.id === 'tomato');
    expect(tomato).toBeDefined();
    await updateFoodPrice('demo-user', 'tomato', 120, 'Test update');
    const after = await fetchFoods(lahoreProfile);
    expect(after.find(f => f.id === 'tomato')?.pricePerKg).toBe(120);
    expect(after.find(f => f.id === 'tomato')?.priceSource).toBe('Test update');
    // Restore the seed price so other tests are unaffected.
    await updateFoodPrice('demo-user', 'tomato', tomato!.pricePerKg, tomato!.priceSource);
  });

  it('rejects a zero or negative price', async () => {
    await expect(updateFoodPrice('demo-user', 'tomato', 0)).rejects.toThrow(/above zero/);
  });
});
