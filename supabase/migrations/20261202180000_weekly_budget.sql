-- Weekly-only budgets (Round 4). The plan is a 7-day plan, so the
-- budget is asked and stored as a weekly amount only.
--
-- Existing rows are converted, not dropped:
--   a daily amount becomes weekly  (amount * 7)
--   a monthly amount becomes weekly (amount * 7 / 30)
-- so a user who had Rs 800/day keeps the same spending power
-- (Rs 5,600/week) and a user who had Rs 30,000/month keeps
-- Rs 7,000/week.
update public.user_budgets
set amount = round(
  case
    when budget_period = 'daily' then amount * 7
    when budget_period = 'monthly' then amount * 7 / 30
    else amount
  end,
  2
),
    budget_period = 'weekly';

alter table public.user_budgets
  alter column budget_period set default 'weekly';

alter table public.user_budgets
  drop constraint if exists user_budgets_budget_period_check;

alter table public.user_budgets
  add constraint user_budgets_budget_period_check
  check (budget_period = 'weekly');
