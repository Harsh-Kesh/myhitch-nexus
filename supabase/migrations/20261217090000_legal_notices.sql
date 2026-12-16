-- legal_notices: who was emailed the notice of which legal document version (src/lib/server/legalNotices.ts,
-- the standard's noticeDays). One row per address per version, claimed ('sending') before the email goes,
-- then 'sent' or 'failed'; a failed send is retried by a later run. A row left at 'sending' (the server
-- stopped mid-send) is never retried, so nobody is emailed twice.
--
-- Additive: one new table, no existing row or column changed. Safe to run more than once.
-- Not applied by the code. Nexus has one shared database: apply it BEFORE deploying the code that needs it.
-- Until then POST /api/nexboard/legal/notices/run answers 500.

create table if not exists legal_notices (
  document_id uuid not null,
  version integer not null,
  email text not null check (email = lower(email)),
  account_id uuid,                 -- no foreign key: the record outlives the account
  status text not null check (status in ('sending', 'sent', 'failed')),
  attempts integer not null default 1,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (document_id, version, email)
);
alter table legal_notices enable row level security;
