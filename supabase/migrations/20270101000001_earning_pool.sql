-- MYHitch earnings pool: each month NexBoard gives MYHitch's income; income / ratio
-- (1,000,000 : 1 by default) is shared between earning channels' songs, videos and films by
-- a score of views, watch time, follows, likes and comments (src/lib/earningPool.ts).

-- Plays by day: one row per viewer, title and Sydney day. The row is the view; watch
-- seconds add up from the player's progress saves (engagement.ts saveWatchProgress).
create table if not exists content_play_days (
  video_id uuid not null references videos(id) on delete cascade,
  account_id uuid not null references accounts(id) on delete cascade,
  day date not null,
  watch_seconds integer not null default 0,
  primary key (video_id, account_id, day)
);
create index if not exists content_play_days_day_idx on content_play_days(day);

-- Real likes on a title (the Like button only ever added to a local count before).
create table if not exists video_likes (
  video_id uuid not null references videos(id) on delete cascade,
  account_id uuid not null references accounts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (video_id, account_id)
);
create index if not exists video_likes_created_at_idx on video_likes(created_at);

-- The title a follow came from, when it came from a title's page.
alter table channel_follows add column if not exists source_video_id uuid references videos(id) on delete set null;

-- Set from NexBoard. Weights are basis points (100 = 1%) and add up to 10000.
create table if not exists earning_pool_settings (
  id smallint primary key default 1 check (id = 1),
  ratio bigint not null default 1000000 check (ratio >= 1),
  views_bp integer not null default 4000,
  watch_bp integer not null default 2500,
  follows_bp integer not null default 1500,
  likes_bp integer not null default 1000,
  comments_bp integer not null default 1000,
  song_multiplier numeric(5, 2) not null default 1.00,
  video_multiplier numeric(5, 2) not null default 1.20,
  film_multiplier numeric(5, 2) not null default 2.00,
  updated_at timestamptz not null default now(),
  check (views_bp + watch_bp + follows_bp + likes_bp + comments_bp = 10000),
  check (least(views_bp, watch_bp, follows_bp, likes_bp, comments_bp) >= 0)
);
insert into earning_pool_settings (id) values (1) on conflict (id) do nothing;

-- One calendar month (Sydney). Draft until NexBoard finalises it; then its amounts count
-- in each channel's balance and it can't change. Settings are copied in when calculated.
create table if not exists earning_periods (
  id uuid primary key default gen_random_uuid(),
  period text not null unique check (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  starts_on date not null,
  ends_on date not null,
  income_minor bigint not null check (income_minor >= 0),
  currency text not null default 'AUD',
  ratio bigint not null,
  settings jsonb not null,
  pool_minor bigint not null,
  allocated_minor bigint not null,
  status text not null default 'draft' check (status in ('draft', 'final')),
  calculated_at timestamptz not null default now(),
  finalized_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists earning_period_items (
  id uuid primary key default gen_random_uuid(),
  period_id uuid not null references earning_periods(id) on delete cascade,
  video_id uuid references videos(id) on delete set null,
  channel_id uuid not null references organizations(id) on delete cascade,
  title text not null,
  content_group text not null check (content_group in ('song', 'video', 'film')),
  views integer not null,
  watch_seconds bigint not null,
  follows integer not null,
  likes integer not null,
  comments integer not null,
  score numeric not null,
  multiplier numeric(5, 2) not null,
  share numeric not null,
  amount_minor bigint not null
);
create index if not exists earning_period_items_period_idx on earning_period_items(period_id);
create index if not exists earning_period_items_channel_idx on earning_period_items(channel_id);

alter table content_play_days enable row level security;
alter table video_likes enable row level security;
alter table earning_pool_settings enable row level security;
alter table earning_periods enable row level security;
alter table earning_period_items enable row level security;
