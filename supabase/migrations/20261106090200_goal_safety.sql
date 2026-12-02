-- Goal safety and history updates.

alter table public.user_goals
  add column if not exists goal_mode text not null default 'standard'
    check (goal_mode in ('standard', 'lean_gain', 'recomp')),
  add column if not exists bmi numeric(5, 2),
  add column if not exists height_value numeric(5, 1),
  add column if not exists current_weight_value numeric(5, 1);

alter table public.profiles
  add column if not exists bmi numeric(5, 2);

create table if not exists public.goal_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  previous_goal text,
  new_goal text not null,
  weight_at_change numeric(5, 1),
  target_weight numeric(5, 1),
  bmi_at_change numeric(5, 2),
  goal_mode text not null default 'standard'
    check (goal_mode in ('standard', 'lean_gain', 'recomp')),
  changed_at timestamptz not null default now()
);

create index if not exists goal_history_user_changed_idx
  on public.goal_history (user_id, changed_at desc);

alter table public.goal_history enable row level security;

drop policy if exists "goal_history_select_own" on public.goal_history;
create policy "goal_history_select_own"
  on public.goal_history for select
  using (auth.uid() = user_id);

drop policy if exists "goal_history_insert_own" on public.goal_history;
create policy "goal_history_insert_own"
  on public.goal_history for insert
  with check (auth.uid() = user_id);

create or replace trigger user_goals_set_updated_at
  before update on public.user_goals
  for each row execute function public.set_updated_at();
