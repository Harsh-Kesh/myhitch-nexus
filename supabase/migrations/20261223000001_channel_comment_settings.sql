-- What a channel wants held before it shows on its videos (Studio, Comments). The page has
-- always had these switches, but its table was created by the page itself with the wrong type
-- for channel_id, so creating it failed every time: opening the page gave an error, and nothing
-- anyone chose was ever saved.
create table if not exists public.channel_comment_settings (
  channel_id uuid primary key references public.organizations(id) on delete cascade,
  hold_links boolean not null default true,
  hold_new_accounts boolean not null default false,
  blocked_words jsonb not null default '["scam", "free money", "click here", "crypto giveaway"]'::jsonb,
  updated_at timestamptz not null default now()
);

-- Only the site's server reads this, and it connects as the owner.
alter table public.channel_comment_settings enable row level security;
