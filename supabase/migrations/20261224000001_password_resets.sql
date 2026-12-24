-- "Forgot password?" links. Only the SHA-256 of a link's code is stored, so reading this table
-- can never open an account. A link works once, for one hour.
create table if not exists public.password_resets (
  token_hash text primary key,
  account_id uuid not null references public.accounts(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz
);

create index if not exists password_resets_account_id_idx on public.password_resets(account_id);

-- Only the site's server reads this, and it connects as the owner.
alter table public.password_resets enable row level security;
