# fetch-weekly-prices

Weekly Lahore price fetch. Runs every **Sunday** so the next week's meal
plans and grocery lists use fresh Lahore prices. Other Pakistani cities are
derived from Lahore in the app (`priceForCity` in `src/utils/budget.ts`),
so only Lahore rows need updating.

## What it does

1. Fetches the Lahore open-market list from **Pucho** —
   `https://pucho.pk/commodities` (plain rendered HTML, parseable from a
   server). UrduPoint was tested on 2026-12-02 and is blocked by Cloudflare
   (HTTP 403) for server fetches; Rozdaam is Karachi-only. If Pucho changes
   its markup, the parser in `../_shared/lahorePrices.ts` must be updated
   and the fixture in `__tests__/fixtures/pucho-lahore-2026-12-02.html`
   refreshed.
2. Maps page names to NutriFit food ids (tomato, onion, potato, chicken,
   eggs, milk, rice, oil, ghee, daal/pulses, fruit). Two quirks:
   - "Atta 10 kg" is priced per 10 kg bag (Rs 1,275 → Rs 127.5/kg).
   - "Eggs Rs 316 / 1 kg" is the per-dozen price mislabelled per kg
     (official Lahore farm-eggs rate the same day: Rs 315/dozen), so eggs
     are stored as quantity 12, unit `dozen`.
3. Validates every price: price must be above zero, and a change of more
   than **50% vs last week's price** is held, not inserted.
4. On fetch failure or a missing item: **keeps last week's price** — nothing
   is deleted and no zero is inserted. Missing/held items are listed in the
   function's JSON response.
5. Upserts into `food_prices` with country `PK`, city `Lahore`,
   `observed_at` = today, `valid_until` = +7 days, and `price_source`
   naming the source and date, e.g. `Pucho Lahore open-market rates, 2026-12-07`.

Items Pucho does not list (sugar is listed; paneer, tofu, peanuts,
almonds, fish, masala, cooking oil, ghee, most daals) are **not** touched:
their last price stays live and the admin updates them monthly from the
Admin screen.

## Deploy (manual — not live yet)

```bash
supabase functions deploy fetch-weekly-prices
supabase secrets set SUPABASE_SERVICE_ROLE_KEY=...   # server-side only
```

The scheduled caller uses the service role, so this function runs with
`verify_jwt = false` in `supabase/config.toml` (other functions keep
`verify_jwt = true`). Never put the service-role key in the app.

## Schedule (pg_cron, weekly Sunday 00:30 PKT)

In the Supabase SQL editor (needs `pg_cron` + `pg_net` enabled):

```sql
select cron.schedule(
  'nutrifit-weekly-lahore-prices',
  '30 19 * * 0',  -- 00:30 PKT = 19:30 UTC, every Sunday
  $$
  select net.http_post(
    url := 'https://<project-ref>.supabase.co/functions/v1/fetch-weekly-prices',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || '<service-role-key>'
    ),
    body := '{}'::jsonb
  );
  $$
);
```

Replace `<project-ref>` and the key with the project's values. Verify the
first run in the function logs and in `food_prices` (check
`observed_at`/`price_source` for Lahore rows), then confirm a plan
generated on Monday uses the new prices.

## Tests

The pure parser lives in `../_shared/lahorePrices.ts` and is tested by
`__tests__/lahorePrices.test.ts` against the saved fixture — no live fetch
in tests. Deno and the Supabase CLI are not installed in this workspace,
so the function itself has not been run live.
