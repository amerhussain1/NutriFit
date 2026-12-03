import { errorResponse, handleOptions, HttpError, jsonResponse } from '../_shared/http.ts';
import { createServiceClient } from '../_shared/supabase.ts';
import {
  mapPuchoPrices,
  parsePuchoPrices,
  PUCHO_SOURCE_NAME,
  PUCHO_URL,
  validateFetchedPrice,
  type LahorePriceUpsert,
} from '../_shared/lahorePrices.ts';

// Weekly Lahore price fetch. Runs every Sunday before the next week's
// plans are generated. NOT live until the owner deploys it and enables the
// scheduled call — see README.md in this folder.
//
// Rules, in order:
// 1. Fetch failure or a missing item: KEEP LAST WEEK'S PRICE. Nothing is
//    deleted and no zero price is ever inserted.
// 2. A price above zero whose change vs last week is over 50% is held, not
//    inserted — the old price stays live.
// 3. Accepted prices are upserted for PK / Lahore with observed_at = today
//    and valid_until = +7 days, so the app marks them stale after a week.
//
// The scheduled caller authenticates with the service role, so this
// function runs with verify_jwt = false in supabase/config.toml. The
// service-role key lives only in Supabase secrets, never in the app.

Deno.serve(async req => {
  const preflight = handleOptions(req);
  if (preflight) {
    return preflight;
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Use POST.' }, 405);
  }

  try {
    const service = createServiceClient();
    const today = new Date();
    const todayKey = today.toISOString().slice(0, 10);
    const validUntil = new Date(today.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const source = `${PUCHO_SOURCE_NAME}, ${todayKey}`;

    let html: string;
    try {
      const res = await fetch(PUCHO_URL, {
        headers: { 'User-Agent': 'NutriFit weekly price fetch (contact: app owner)' },
      });
      if (!res.ok) {
        throw new Error(`Pucho returned HTTP ${res.status}`);
      }
      html = await res.text();
    } catch (error) {
      // Fetch failed: keep every last week's price, report the failure.
      return jsonResponse({
        ok: false,
        error: (error as Error).message,
        keptLastWeek: true,
        inserted: 0,
        held: [],
        missing: [],
      });
    }

    const parsed = parsePuchoPrices(html);
    if (parsed.length === 0) {
      return jsonResponse({
        ok: false,
        error: 'No prices could be parsed from the Lahore list page.',
        keptLastWeek: true,
        inserted: 0,
        held: [],
        missing: [],
      });
    }
    const { upserts, unmapped } = mapPuchoPrices(parsed);

    // Resolve canonical_name slugs (e.g. "apple") to food_items.id UUIDs.
    const slugs = [...new Set(upserts.map(u => u.foodItemId))];
    const { data: foodRows, error: foodLookupError } = await service
      .from('food_items')
      .select('id, canonical_name')
      .in('canonical_name', slugs);
    if (foodLookupError) {
      throw new HttpError(500, foodLookupError.message, 'food_item_lookup_failed');
    }

    const idBySlug = new Map<string, string>();
    for (const food of foodRows ?? []) {
      if (food.id && food.canonical_name) {
        idBySlug.set(food.canonical_name, food.id);
      }
    }

    const resolvedUpserts: LahorePriceUpsert[] = [];
    const missingFromCatalogue: string[] = [];
    for (const upsert of upserts) {
      const uuid = idBySlug.get(upsert.foodItemId);
      if (uuid) {
        resolvedUpserts.push({ ...upsert, foodItemId: uuid });
      } else {
        missingFromCatalogue.push(upsert.foodItemId);
      }
    }

    // Last week's prices (per-kg equivalent) for the 50% check.
    const { data: lastWeek, error: lastWeekError } = await service
      .from('food_prices')
      .select('food_item_id, price_amount, quantity_amount, quantity_unit')
      .eq('country_code', 'PK')
      .eq('city', 'Lahore');
    if (lastWeekError) {
      throw new HttpError(500, lastWeekError.message, 'last_week_lookup_failed');
    }
    const lastWeekPerKg = new Map<string, number>();
    for (const row of lastWeek ?? []) {
      const quantity = Number(row.quantity_amount ?? 1) || 1;
      const unit = String(row.quantity_unit ?? 'g').toLowerCase();
      const grams = unit === 'kg' ? quantity * 1000 : unit === 'dozen' ? quantity * 50 : quantity;
      lastWeekPerKg.set(row.food_item_id, (Number(row.price_amount) / grams) * 1000);
    }

    const accepted: LahorePriceUpsert[] = [];
    const held: Array<{ foodItemId: string; reason: string }> = [];
    for (const upsert of resolvedUpserts) {
      const check = validateFetchedPrice(upsert.pricePerKg, lastWeekPerKg.get(upsert.foodItemId) ?? null);
      if (!check.ok) {
        held.push({ foodItemId: upsert.foodItemId, reason: check.reason });
      } else {
        accepted.push(upsert);
      }
    }

    let inserted = 0;
    for (const upsert of accepted) {
      const { data: existing } = await service
        .from('food_prices')
        .select('id')
        .eq('food_item_id', upsert.foodItemId)
        .eq('country_code', 'PK')
        .eq('city', 'Lahore')
        .maybeSingle();
      const row = {
        food_item_id: upsert.foodItemId,
        country_code: 'PK',
        city: 'Lahore',
        price_amount: upsert.priceAmount,
        currency_code: 'PKR',
        quantity_amount: upsert.quantityAmount,
        quantity_unit: upsert.quantityUnit,
        price_source: source,
        observed_at: today.toISOString(),
        valid_until: validUntil,
      };
      const { error } = existing?.id
        ? await service.from('food_prices').update(row).eq('id', existing.id)
        : await service.from('food_prices').insert(row);
      if (error) {
        throw new HttpError(500, error.message, 'price_upsert_failed');
      }
      inserted += 1;
    }

    return jsonResponse({
      ok: true,
      source,
      fetched: parsed.length,
      inserted,
      held,
      unmapped,
      missingFromCatalogue,
      keptLastWeek: held.length > 0,
    });
  } catch (error) {
    return errorResponse(error);
  }
});