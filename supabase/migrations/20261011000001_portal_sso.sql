-- Columns for "Sign in with MYHitch Business". This change was made on the live database
-- without its file being committed, so a new environment built from these files lacked it.
-- Same version number as live's own history, so live skips it.

alter table accounts add column if not exists portal_email_verified boolean not null default false;
alter table accounts add column if not exists last_portal_login_at timestamptz;
alter table accounts add column if not exists terms_accepted_at timestamptz;
alter table accounts add column if not exists onboarding_completed_at timestamptz;
