-- Plan prices set from MYHitch NexBoard (plan_change_v1 on a plan's amountCents; NEXBOARD_DATA_CONTRACT.md).
--
-- plan_prices: every price NexBoard has set, kept for good. The price in effect for a plan and
-- billing interval is the newest row whose effective_from has passed; with none, the price in
-- src/lib/planCatalog.ts. The pricing page, checkout, the MYHitch app (through the hub) and
-- NexBoard's GET plans all read it through src/lib/server/planPrices.ts.
--
-- nexboard_plan_moves: the subscribers of a price change sent with existingCustomers
-- "move_at_renewal". Each is emailed first, and their Stripe subscription moves to the new
-- price at the first renewal at least 30 days after that email.
--
-- Additive: nothing existing is changed or removed. Until this runs, the site keeps the prices
-- in code, and NexBoard's price changes answer 500.
create table if not exists public.plan_prices (
  id uuid primary key default gen_random_uuid(),
  plan text not null check (plan in ('premium', 'family', 'business')),
  billing_interval text not null check (billing_interval in ('month', 'year')),
  amount_minor integer not null check (amount_minor between 100 and 1000000),
  effective_from timestamptz not null,
  change_id text not null unique references public.nexboard_plan_changes (change_id),
  created_at timestamptz not null default now()
);

create index if not exists plan_prices_current_idx on public.plan_prices (plan, billing_interval, effective_from desc);

create table if not exists public.nexboard_plan_moves (
  change_id text not null references public.nexboard_plan_changes (change_id),
  subscription_id uuid not null,
  account_id uuid not null,
  email text not null,
  status text not null default 'waiting' check (status in ('waiting', 'sending', 'noticed', 'failed', 'moved', 'gone')),
  attempts integer not null default 0,
  notice_sent_at timestamptz,
  moved_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (change_id, subscription_id)
);

create index if not exists nexboard_plan_moves_open_idx on public.nexboard_plan_moves (status) where status in ('waiting', 'failed', 'noticed');

-- Only the site's server reads these, and it connects as the owner.
alter table public.plan_prices enable row level security;
alter table public.nexboard_plan_moves enable row level security;
