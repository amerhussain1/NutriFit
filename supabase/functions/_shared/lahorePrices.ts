// Weekly Lahore price parsing for the fetch-weekly-prices Edge Function.
// Pure module: no Deno or Supabase imports, so it is unit-tested with Jest
// from __tests__/lahorePrices.test.ts against a saved HTML fixture.
//
// Source: Pucho (https://pucho.pk/commodities) — Lahore open-market prices.
// UrduPoint was tested on 2026-12-02 and is blocked by Cloudflare (403) for
// server fetches; Rozdaam is Karachi-only. Pucho returns plain rendered HTML.
//
// Two Pucho quirks are handled explicitly:
// - "Atta 10 kg" is priced per 10 kg bag, not per kg.
// - "Eggs Rs 316 / 1 kg" is the per-dozen price mislabelled per kg: the
//   official Lahore farm-eggs rate on the same day was Rs 315/dozen. Eggs
//   are therefore stored as quantity 12, unit 'dozen'.

export const PUCHO_URL = 'https://pucho.pk/commodities';
export const PUCHO_SOURCE_NAME = 'Pucho Lahore open-market rates';

/** One price read from the page, before unit conversion. */
export interface ParsedPuchoPrice {
  name: string;
  price: number;
  unit: string;
}

/** One price ready to upsert into food_prices. */
export interface LahorePriceUpsert {
  foodItemId: string;
  priceAmount: number;
  quantityAmount: number;
  quantityUnit: string;
  /** Price per kg, for the >50% validation and for tests. */
  pricePerKg: number;
}

interface PuchoMapping {
  foodItemId: string;
  quantityAmount: number;
  quantityUnit: string;
  /** grams per quantity unit, used for the per-kg equivalent. */
  gramsPerUnit: number;
}

const PUCHO_ITEM_MAP: Record<string, PuchoMapping> = {
  apple: { foodItemId: 'apple', quantityAmount: 1000, quantityUnit: 'g', gramsPerUnit: 1000 },
  banana: { foodItemId: 'banana', quantityAmount: 1000, quantityUnit: 'g', gramsPerUnit: 1000 },
  dates: { foodItemId: 'dates', quantityAmount: 1000, quantityUnit: 'g', gramsPerUnit: 1000 },
  guava: { foodItemId: 'guava', quantityAmount: 1000, quantityUnit: 'g', gramsPerUnit: 1000 },
  'atta 10 kg': { foodItemId: 'wheat-flour', quantityAmount: 10, quantityUnit: 'kg', gramsPerUnit: 10000 },
  'garam flour (basin)': { foodItemId: 'besan', quantityAmount: 1000, quantityUnit: 'g', gramsPerUnit: 1000 },
  sugar: { foodItemId: 'sugar', quantityAmount: 1000, quantityUnit: 'g', gramsPerUnit: 1000 },
  chicken: { foodItemId: 'raw-chicken', quantityAmount: 1000, quantityUnit: 'g', gramsPerUnit: 1000 },
  eggs: { foodItemId: 'raw-egg', quantityAmount: 12, quantityUnit: 'dozen', gramsPerUnit: 600 },
  'garam pulse': { foodItemId: 'raw-chana-daal', quantityAmount: 1000, quantityUnit: 'g', gramsPerUnit: 1000 },
  garlic: { foodItemId: 'garlic', quantityAmount: 1000, quantityUnit: 'g', gramsPerUnit: 1000 },
  lemon: { foodItemId: 'lemon', quantityAmount: 1000, quantityUnit: 'g', gramsPerUnit: 1000 },
  onion: { foodItemId: 'onion', quantityAmount: 1000, quantityUnit: 'g', gramsPerUnit: 1000 },
  potato: { foodItemId: 'potato', quantityAmount: 1000, quantityUnit: 'g', gramsPerUnit: 1000 },
  tomato: { foodItemId: 'tomato', quantityAmount: 1000, quantityUnit: 'g', gramsPerUnit: 1000 },
};

/**
 * Parse the rendered Pucho commodities page. React inserts <!-- --> between
 * text nodes, so comments are stripped first; each row is then
 * <span>Name</span><span>Rs 123<span> / 1 kg</span></span>.
 */
export function parsePuchoPrices(html: string): ParsedPuchoPrice[] {
  const clean = html.replace(/<!--.*?-->/g, '');
  const pattern =
    /<span[^>]*>([A-Za-z][A-Za-z0-9 &'\-()]{0,40})<\/span>\s*<span[^>]*>\s*Rs\s*([\d,]+(?:\.\d+)?)\s*<span[^>]*>\s*\/\s*([^<]+)<\/span>/g;
  const found: ParsedPuchoPrice[] = [];
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(clean)) !== null) {
    const price = Number(match[2].replace(/,/g, ''));
    if (Number.isFinite(price) && price > 0) {
      found.push({ name: match[1].trim(), price, unit: match[3].trim() });
    }
  }
  return found;
}

/** Map parsed page rows to NutriFit foods. Unknown names are skipped. */
export function mapPuchoPrices(parsed: ParsedPuchoPrice[]): {
  upserts: LahorePriceUpsert[];
  unmapped: string[];
} {
  const upserts: LahorePriceUpsert[] = [];
  const unmapped: string[] = [];
  for (const row of parsed) {
    const mapping = PUCHO_ITEM_MAP[row.name.toLowerCase()];
    if (!mapping) {
      unmapped.push(row.name);
      continue;
    }
    upserts.push({
      foodItemId: mapping.foodItemId,
      priceAmount: row.price,
      quantityAmount: mapping.quantityAmount,
      quantityUnit: mapping.quantityUnit,
      pricePerKg: Math.round((row.price / mapping.gramsPerUnit) * 1000 * 100) / 100,
    });
  }
  return { upserts, unmapped };
}

/**
 * Validate one fetched price. A price of zero or less is never stored.
 * A change of more than 50% against last week's price is held, not
 * inserted — the old price stays live and the item is reported as held.
 */
export function validateFetchedPrice(
  pricePerKg: number,
  lastWeekPricePerKg: number | null,
): { ok: true } | { ok: false; reason: string } {
  if (!Number.isFinite(pricePerKg) || pricePerKg <= 0) {
    return { ok: false, reason: 'price must be above zero' };
  }
  if (lastWeekPricePerKg != null && lastWeekPricePerKg > 0) {
    const change = Math.abs(pricePerKg - lastWeekPricePerKg) / lastWeekPricePerKg;
    if (change > 0.5) {
      return {
        ok: false,
        reason: `change of ${Math.round(change * 100)}% vs last week exceeds 50%`,
      };
    }
  }
  return { ok: true };
}
