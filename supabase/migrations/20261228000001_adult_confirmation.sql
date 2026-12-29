-- When the account holder confirmed they are 18 or over, before their first R18+ title.
-- Null until then. Playback of an R18+ title (age_rating 18) needs it, on the website and
-- in the MYHitch app alike (playbackAuthorization.ts).
alter table accounts add column if not exists adult_confirmed_at timestamptz;
