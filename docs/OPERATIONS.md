# Operations

Deployment, monitoring, backup and recovery, as they actually exist today. Where something is a real, tested capability it's described as one; where it's a platform capability that exists but hasn't been exercised as a deliberate drill, that's said plainly rather than implied.

## Architecture at a glance

- **App**: Next.js, deployed on Railway. `next build && next start` in production — the same command the e2e suite runs locally against, so a local pass is a meaningful signal for a real deploy.
- **Database and file storage**: one Supabase project, `myhitch-nexus`, with three separate environments. Live is the project itself; development and pre-production are long-lived branches inside it. Each has its own database, storage and keys, so nothing done on one shows on another. See **Environments** below.
- **Error tracking**: Sentry, configured via `NEXT_PUBLIC_SENTRY_DSN`.
- **Search**: Typesense, backing real catalogue search and browse.
- **Payments**: Stripe, live in test/sandbox mode (Checkout, Billing subscriptions, Connect payouts, webhooks).

## Environments

| Site | Railway environment | Supabase branch | Code |
|---|---|---|---|
| dev.myhitchnexus.com.au | development | `development` | `redesign/cinematic` |
| pre.myhitchnexus.com.au | pre-production | `pre-production` | `redesign/cinematic` |
| myhitchnexus.com.au | production | `main` (the project itself) | `main` |

- Each Railway environment has its own `DATABASE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `SUPABASE_SECRET_KEY`. All four must come from the same Supabase branch. Two of them are built into the pages, so a change needs a new deployment.
- Development and pre-production hold made-up data only. Never copy accounts, sessions or payments from live.
- Scripts and tests that write data import `scripts/refuse-live.mjs`, which stops them if the settings point at live.

### Changing the database

1. Add a file to `supabase/migrations` and commit it. Never change a database by hand: a new environment is built only from these files.
2. Run `scripts/apply-migrations.mjs` with the development settings, then the pre-production ones.
3. For live, run it with live's settings and `--live`.

### Setting up an environment from scratch

A new Supabase branch starts almost empty, because most of live's recorded history has names but no SQL. Clear the branch's own `supabase_migrations.schema_migrations` table (never live's), then run with that environment's settings:

```
node scripts/apply-migrations.mjs
node scripts/ensure-storage-buckets.mjs
node scripts/seed-catalogue.mjs
node scripts/backfill-engagement-fields.mjs
node scripts/index-catalogue.mjs
```

The two demo data scripts need Node 22.18 or later; the deployed site runs Node 20, so run those from a computer. Don't run `seed-demo-account.mjs` or `seed-authz-test-accounts.mjs` against a site on the internet: their passwords are in this public repository, and one of the accounts is an administrator. They are for a local database.

## Deployment

1. Push to `main` on GitHub — Railway is connected to this repository and builds/deploys automatically on push.
2. Railway runs `next build` and, on success, swaps traffic to the new build. There is no separate manual deploy step.
3. Watch the Railway deployment logs for build failures; a failed build leaves the previous version serving traffic (Railway doesn't cut over until the new build succeeds).

**Before pushing anything that changes app behaviour**: run `npx tsc --noEmit` and `npm run build` locally first — both are fast, free, and catch the large majority of deploy-time failures before they reach Railway's build queue.

**Environment variables** live in Railway's own dashboard for production, and in `.env.local` (gitignored) for local development — the two are not automatically synced. `.env.example` documents every variable the app expects; a variable missing from Railway's production config fails the same way it does locally (most integrations throw a clear "not configured" error rather than a silent failure — see `stripeClient.ts`'s `StripeNotConfiguredError` for the pattern followed throughout).

## Monitoring

- **Error tracking**: real, via Sentry — unhandled exceptions on both client and server are captured today.
- **Uptime/latency alerting**: not yet configured. There is no paged alert today if the site goes down or slows down; the first signal would be Sentry's own error volume or a manual check.
- **Scheduled health checks**: not yet configured.

Setting up uptime alerting (e.g. a simple external ping against the homepage and a couple of API routes, alerting to email/Slack on failure) is a small, well-scoped task deliberately held as a pre-launch item rather than done ad hoc today — see the note on AC-10 in `docs/DEVELOPMENT-PLAN.md`.

## Backups and recovery

- **Database**: Supabase's own plan-level backups apply (point-in-time recovery, retention depending on the project's plan tier) — this is a platform capability, not something this codebase configures. **It has not been exercised as a real restore drill.** Treat "we have backups" and "we have a tested restore procedure" as two different claims until the second one is actually done.
- **Application**: stateless — a bad deploy is recovered by redeploying the last known-good commit (`git revert` + push, or re-running Railway's deploy for a previous build if Railway's UI offers a one-click redeploy on this plan). There is no separate application-state backup to restore, since nothing persists outside Postgres and Stripe.
- **Rollback drill**: not yet performed. The mechanism above is believed correct based on how Railway and Git work, but "believed correct" and "tested under pressure" are different things — this is the other half of the AC-10 item already flagged as a deliberate pre-launch measure, not done today.

## Incident response (today's reality)

There is no on-call rotation or paging system yet. If something breaks in production:

1. Check Sentry first for the error.
2. Check Railway's deployment logs for a build/runtime issue.
3. If a recent deploy caused it, revert the commit and push — Railway redeploys automatically.
4. If it's data-related, try the fix on development first. Scripts refuse to write to live, so a live correction is a deliberate step of its own.

## What's deliberately not done yet

Explicitly deferred, not overlooked — each needs a scheduled, low-traffic window and sign-off rather than being slipped into routine work:

- A real third-party penetration test.
- A scheduled uptime/alerting setup.
- A real, timed backup-restore drill.
- A real rollback drill under simulated failure.

These four are the practical content of "AC-10 (Operations)" in the traceability doc. They're infrastructure/process work, not code changes, and are correctly sequenced as pre-launch measures rather than done piecemeal today.
