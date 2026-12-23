-- The host's "Slow mode" switch on a live page: one message per viewer every 30 seconds.
-- It used to live only in the host's own browser, so nobody else was ever slowed down.
alter table live_events add column if not exists slow_mode boolean not null default false;
