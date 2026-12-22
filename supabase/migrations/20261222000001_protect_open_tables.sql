-- Turns on row-level security for the 27 tables created without it. Until now anyone holding
-- Supabase's public key could read and change them through its web API.
-- The site is unaffected: it connects as the owner, which row rules don't restrict, and the
-- other tables already work this way. No policies are needed because nothing uses the public key.
-- Already applied by hand to development and live on 2026-12-22; running it again changes nothing.
alter table public.organization_verification enable row level security;
alter table public.organization_documents enable row level security;
alter table public.series enable row level security;
alter table public.creator_tips enable row level security;
alter table public.api_keys enable row level security;
alter table public.client_reviews enable row level security;
alter table public.enterprise_transfers enable row level security;
alter table public.live_chat_messages enable row level security;
alter table public.live_stream_polls enable row level security;
alter table public.live_stream_poll_votes enable row level security;
alter table public.creator_posts enable row level security;
alter table public.creator_post_likes enable row level security;
alter table public.creator_post_comments enable row level security;
alter table public.organization_invitations enable row level security;
alter table public.account_profiles enable row level security;
alter table public.live_events enable row level security;
alter table public.viewer_playlists enable row level security;
alter table public.viewer_playlist_items enable row level security;
alter table public.video_comment_likes enable row level security;
alter table public.business_leads enable row level security;
alter table public.product_links enable row level security;
alter table public.video_product_links enable row level security;
alter table public.video_versions enable row level security;
alter table public.enterprise_sso_configs enable row level security;
alter table public.support_tickets enable row level security;
alter table public.review_comments enable row level security;
alter table public.notifications enable row level security;
