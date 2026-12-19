-- One business's own terms sent by NexBoard (POST /api/nexboard/business-accounts/{accountId}/terms,
-- account_terms_v1; NEXBOARD_DATA_CONTRACT.md): its own transaction fee and a percentage off or on
-- top of its subscription price, approved by a Director after Finance and Legal review.
--
-- Additive: no existing row is changed or deleted. Two existing tables gain a nullable column:
--   * entitlements.platform_fee_bp: the fee rate a rent/buy/PPV was charged at (the business's own
--     terms, else the catalogue's commission). Null on older rows, which keep reading their rate
--     from commission_rates at the sale's time, as before.
--   * creator_tips.platform_fee_bp: the same for a tip (null on older rows: the 10% catalogue fee).
--
-- Apply BEFORE deploying the code that writes these columns: until then a paid rent/buy/PPV or a
-- tip fails to record (its webhook answers 500 and Stripe retries it).

create table if not exists nexboard_account_terms (
  terms_id text primary key check (char_length(terms_id) between 1 and 200),
  -- accounts.id as text, without a foreign key, so a request for an unknown account is kept too
  -- (refused) and the same termsId answers the same however often it is sent.
  account_id text not null,
  payload jsonb not null,
  fee_rate_bp integer check (fee_rate_bp between 0 and 10000),
  fee_reset boolean not null default false,
  subscription_adjust_bp integer check (subscription_adjust_bp between -10000 and 10000),
  effective_from timestamptz not null,
  effective_until timestamptz,
  reason text,
  status text not null check (status in ('applied', 'scheduled', 'refused')),
  refusal_code text,
  refusal_reason text,
  applied_at timestamptz,
  -- When the subscription went back to the list price at effective_until.
  ended_at timestamptz,
  notice_sent_at timestamptz,
  -- notice: true with no email provider on Nexus: logged instead of sent.
  notice_logged_at timestamptz,
  manual_steps jsonb not null default '[]',
  received_at timestamptz not null default now()
);

create index if not exists nexboard_account_terms_account_idx on nexboard_account_terms (account_id, effective_from desc);

alter table nexboard_account_terms enable row level security;

alter table entitlements add column if not exists platform_fee_bp integer check (platform_fee_bp between 0 and 10000);
alter table creator_tips add column if not exists platform_fee_bp integer check (platform_fee_bp between 0 and 10000);
