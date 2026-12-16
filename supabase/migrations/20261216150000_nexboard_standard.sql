-- MYHitch NexBoard platform data standard (NEXBOARD_DATA_CONTRACT.md): legal documents
-- sent by NexBoard, acceptances tied to them, the lawyer's decisions on legal matters,
-- approved price changes, and a subscription history written by the database itself.
--
-- Additive: no existing row is changed or deleted. The two changes to an existing table:
--   * legal_acceptances gains document_id / version / sha256 / place (null on old rows,
--     which keep their 'pending-legal-text' placeholder), document_type is no longer
--     limited to two values (NexBoard sends types such as terms_of_use), and the
--     foreign key to accounts is dropped so an acceptance outlives a deleted account
--     (the standard: "Never delete an acceptance record").
--   * subscriptions gets an AFTER trigger that appends to subscription_events.
--
-- Also widens subscription_payments.plan to allow 'enterprise': an Enterprise invoice
-- (plan 'enterprise' since 20260930000014) failed that check, so its payment was never
-- recorded and the webhook answered 500.
--
-- Apply BEFORE deploying the code that reads these tables. Until then the legal pages
-- show "being prepared", sign-up records acceptances as it does today, and the
-- /api/nexboard/* routes that read these tables answer 500.

-- ---------------------------------------------------------------------------
-- 1. Legal document versions sent by NexBoard (POST /api/nexboard/legal/documents)
-- ---------------------------------------------------------------------------
create table if not exists legal_document_versions (
  document_id uuid not null,
  version integer not null check (version > 0),
  send_id text not null unique check (char_length(send_id) between 1 and 200),
  platform text not null default 'nexus',
  type text not null check (type ~ '^[a-z0-9][a-z0-9_]{0,59}$'),
  title text not null check (char_length(title) between 1 and 300),
  country text not null check (country ~ '^[A-Z]{2}$'),
  language text not null check (language ~ '^[a-z]{2}$'),
  effective_from timestamptz not null,
  body text not null check (char_length(body) between 1 and 1000000),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  summary_of_changes text check (char_length(summary_of_changes) <= 8000),
  acceptance text not null check (acceptance in ('none', 'new_users', 'everyone_at_next_sign_in')),
  notice_days integer not null default 0 check (notice_days between 0 and 365),
  approved_at timestamptz,
  received_at timestamptz not null default now(),
  primary key (document_id, version)
);

-- A version is kept as sent, for good.
create or replace function legal_version_never_changes()
returns trigger language plpgsql as $$
begin
  raise exception 'A legal document version is never changed or deleted. Send a new version.' using errcode = '42501';
end $$;

drop trigger if exists legal_version_never_changes on legal_document_versions;
create trigger legal_version_never_changes before update or delete on legal_document_versions
  for each row execute function legal_version_never_changes();

alter table legal_document_versions enable row level security;

-- ---------------------------------------------------------------------------
-- 2. Acceptances tied to the exact version accepted
-- ---------------------------------------------------------------------------
alter table legal_acceptances add column if not exists document_id uuid;
alter table legal_acceptances add column if not exists version integer;
alter table legal_acceptances add column if not exists sha256 text;
alter table legal_acceptances add column if not exists place text
  check (place in ('sign_up', 'sign_in', 'checkout', 'listing', 'submission'));

alter table legal_acceptances drop constraint if exists legal_acceptances_document_type_check;
alter table legal_acceptances add constraint legal_acceptances_document_type_check
  check (document_type ~ '^[a-z0-9][a-z0-9_]{0,59}$');

alter table legal_acceptances drop constraint if exists legal_acceptances_account_id_fkey;

create unique index if not exists legal_acceptances_one_per_version
  on legal_acceptances (account_id, document_id, version) where document_id is not null;
create index if not exists legal_acceptances_version_idx
  on legal_acceptances (document_id, version) where document_id is not null;

-- ---------------------------------------------------------------------------
-- 3. The lawyer's decisions on legal matters (POST .../legal/matters/{id}/decision)
-- ---------------------------------------------------------------------------
-- matter_id is the id NexBoard was given, e.g. 'copyright:<uuid>' or 'report:<uuid>'.
create table if not exists legal_matter_decisions (
  decision_id text primary key check (char_length(decision_id) between 1 and 200),
  matter_id text not null,
  action text not null,
  amount_cents bigint check (amount_cents >= 0),
  reasons text not null default '' check (char_length(reasons) <= 8000),
  message_to_parties text not null default '' check (char_length(message_to_parties) <= 8000),
  decided_at timestamptz,
  received_at timestamptz not null default now(),
  status text not null check (status in ('carried_out', 'in_progress', 'refused')),
  carried_out_at timestamptz,
  refusal_code text,
  refusal_reason text,
  manual_steps text[] not null default '{}'
);
create index if not exists legal_matter_decisions_matter_idx on legal_matter_decisions (matter_id, received_at desc);

alter table legal_matter_decisions enable row level security;

-- ---------------------------------------------------------------------------
-- 4. Price changes NexBoard sent (POST /api/nexboard/plans/changes)
-- ---------------------------------------------------------------------------
-- Commission rates are applied by inserting a commission_rates row with the change's
-- effective_from (commissions.ts already picks the rate in effect at each sale's time),
-- so a scheduled change needs no job: it takes effect by itself.
create table if not exists nexboard_plan_changes (
  change_id text primary key check (char_length(change_id) between 1 and 200),
  payload jsonb not null,
  item_id text not null,
  action text not null check (action in ('add', 'update', 'retire')),
  existing_customers text not null default 'keep',
  status text not null check (status in ('applied', 'scheduled', 'refused')),
  effective_from timestamptz not null,
  refusal_code text,
  refusal_reason text,
  commission_rate_id uuid references commission_rates (id),
  created_at timestamptz not null default now()
);

alter table nexboard_plan_changes enable row level security;

-- ---------------------------------------------------------------------------
-- 5. Subscription history, written by a trigger on subscriptions
-- ---------------------------------------------------------------------------
-- No foreign key: the history outlives the subscription row.
create table if not exists subscription_events (
  id bigint generated always as identity primary key,
  subscription_id uuid not null,
  event text not null check (event in ('started', 'renewed', 'upgraded', 'downgraded', 'cancel_requested',
    'ended', 'payment_failed', 'payment_recovered')),
  item_id text not null,
  previous_item_id text,
  amount_cents integer not null,
  currency text not null,
  occurred_at timestamptz not null default now(),
  recorded_at timestamptz not null default now()
);
create index if not exists subscription_events_feed_idx on subscription_events (recorded_at, id);
create index if not exists subscription_events_subscription_idx on subscription_events (subscription_id);

alter table subscription_events enable row level security;

alter table subscription_payments drop constraint if exists subscription_payments_plan_check;
alter table subscription_payments add constraint subscription_payments_plan_check
  check (plan in ('premium', 'family', 'business', 'enterprise'));

-- The plans_v1 item id of a plan and billing interval (src/lib/nexboard/planRules.ts itemIdOf).
create or replace function subscription_item_id(p_plan text, p_interval text)
returns text language sql immutable as $$
  select case when p_plan = 'enterprise' then 'enterprise' else p_plan || '_' || p_interval end
$$;

-- What a subscription row's change means (NEXBOARD_DATA_CONTRACT.md, subscription_events_v1).
-- Upgraded / downgraded compares the monthly equivalent (a yearly price / 12).
create or replace function record_subscription_events()
returns trigger language plpgsql as $$
declare
  item text := subscription_item_id(new.plan, new.billing_interval);
  old_item text;
  new_monthly numeric;
  old_monthly numeric;
begin
  if tg_op = 'INSERT' then
    if new.status in ('active', 'past_due') then
      insert into subscription_events (subscription_id, event, item_id, amount_cents, currency)
      values (new.id, 'started', item, new.price_minor, new.currency);
    end if;
    return new;
  end if;

  old_item := subscription_item_id(old.plan, old.billing_interval);

  if old.status = 'incomplete' and new.status in ('active', 'past_due') then
    insert into subscription_events (subscription_id, event, item_id, amount_cents, currency)
    values (new.id, 'started', item, new.price_minor, new.currency);
    return new;
  end if;

  if old.status <> 'cancelled' and new.status = 'cancelled' then
    insert into subscription_events (subscription_id, event, item_id, amount_cents, currency)
    values (new.id, 'ended', item, new.price_minor, new.currency);
    return new;
  end if;

  if old.status = 'active' and new.status = 'past_due' then
    insert into subscription_events (subscription_id, event, item_id, amount_cents, currency)
    values (new.id, 'payment_failed', item, new.price_minor, new.currency);
  elsif old.status = 'past_due' and new.status = 'active' then
    insert into subscription_events (subscription_id, event, item_id, amount_cents, currency)
    values (new.id, 'payment_recovered', item, new.price_minor, new.currency);
  end if;

  if item <> old_item or new.price_minor <> old.price_minor then
    new_monthly := case when new.billing_interval = 'year' then new.price_minor / 12.0 else new.price_minor end;
    old_monthly := case when old.billing_interval = 'year' then old.price_minor / 12.0 else old.price_minor end;
    insert into subscription_events (subscription_id, event, item_id, previous_item_id, amount_cents, currency)
    values (new.id, case when new_monthly >= old_monthly then 'upgraded' else 'downgraded' end,
            item, old_item, new.price_minor, new.currency);
  elsif new.status = 'active' and old.current_period_end is not null
        and new.current_period_end > old.current_period_end then
    insert into subscription_events (subscription_id, event, item_id, amount_cents, currency)
    values (new.id, 'renewed', item, new.price_minor, new.currency);
  end if;

  if new.cancel_at_period_end and not old.cancel_at_period_end and new.status <> 'cancelled' then
    insert into subscription_events (subscription_id, event, item_id, amount_cents, currency)
    values (new.id, 'cancel_requested', item, new.price_minor, new.currency);
  end if;

  return new;
end $$;

drop trigger if exists subscriptions_record_events on subscriptions;
create trigger subscriptions_record_events after insert or update on subscriptions
  for each row execute function record_subscription_events();

-- Backfill what the existing rows already say: when each started, a pending cancellation,
-- and when a cancelled one ended (its last update). Skipped for any subscription that
-- already has history, so running it again adds nothing.
insert into subscription_events (subscription_id, event, item_id, amount_cents, currency, occurred_at)
select s.id, e.event, subscription_item_id(s.plan, s.billing_interval), s.price_minor, s.currency, e.at
from subscriptions s
cross join lateral (values
  ('started', s.created_at, true),
  ('cancel_requested', s.updated_at, s.cancel_at_period_end and s.status in ('active', 'past_due')),
  ('ended', s.updated_at, s.status = 'cancelled')
) as e (event, at, wanted)
where s.status <> 'incomplete' and e.wanted
  and not exists (select 1 from subscription_events x where x.subscription_id = s.id)
order by s.created_at, s.id, e.at;
