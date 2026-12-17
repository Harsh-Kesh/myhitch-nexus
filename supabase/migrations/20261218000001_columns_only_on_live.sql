-- Three more columns that exist on live but were in no committed file. The admin live-event
-- intervention writes min_age_rating, so without it that action fails in a new environment.
-- Does nothing on live.

alter table live_events add column if not exists min_age_rating text;
alter table creator_tips add column if not exists stripe_account_id text;
alter table entitlements add column if not exists stripe_account_id text;
