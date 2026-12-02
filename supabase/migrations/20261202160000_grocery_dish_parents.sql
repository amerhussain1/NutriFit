-- Round 3: grocery list groups ingredients under their cooked dish.
-- A dish row is a parent (weight only, no price); its ingredient rows are
-- children. Totals sum child ingredient costs only, never the parent.
alter table public.grocery_list_items
  add column if not exists parent_dish_id text,
  add column if not exists parent_dish_name text,
  add column if not exists is_dish_parent boolean not null default false,
  add column if not exists cost_unavailable boolean not null default false;

create index if not exists grocery_list_items_parent_dish_idx
  on public.grocery_list_items (grocery_list_id, parent_dish_id);
