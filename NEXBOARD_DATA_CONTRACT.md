# NexBoard data contract (MYHitch Nexus)

What Nexus gives MYHitch NexBoard, under the MYHitch platform data API standard
(`myhitch-platform-docs/standards/platform-data-api.md`). Field names are the standard's;
this file says what each one means on Nexus. `tests/nexboard.test.mjs` (`npm run test:nexboard`)
fails if a field disappears or the money stops adding up.

## Common

| Topic | On Nexus |
|---|---|
| Base | `https://<nexus>/api/nexboard/`. `next.config.ts` has `trailingSlash: true`: call each path **with a trailing slash** (`/api/nexboard/ping/`); without one Nexus answers `308` to it. |
| Key | Header `x-api-key`, compared in constant time with `NEXBOARD_API_KEY`. Wrong or missing: `401 {"error":"Unauthorized"}`. Not set on Nexus: `501`. |
| Envelope | `{ contract, platform: "nexus", asOf, data, meta }`, `cache-control: no-store`. Errors: `{ error }` with `400`, `401`, `404`, `501` or `500`. |
| Log | One line per call: `[nexboard] <endpoint> <ok|refused|error> <status> <ms> ip=<client>`. Never a body or a key. |
| Code | Routes `src/app/api/nexboard/**`; shared check `src/lib/server/nexboard.ts`; rules (pure, tested) `src/lib/nexboard/*.ts`; database reads `src/lib/server/nexboard{Plans,Legal,Revenue}.ts`, `legalDocuments.ts` (counts: in its route). |
| Tables | `supabase/migrations/20261216150000_nexboard_standard.sql` (apply before deploying). |

| Method | Path | Contract |
|---|---|---|
| GET | `ping` | `ping_v1` |
| GET | `plans` | `plans_v1` |
| POST | `plans/changes` | `plan_change_v1` |
| GET | `plans/changes/{changeId}` | `plan_change_v1` |
| POST / GET | `legal/documents` | `legal_document_v1` / `legal_documents_v1` |
| GET | `legal/acceptances` | `legal_acceptances_v1` |
| GET | `legal/matters` | `legal_matters_v1` |
| GET | `legal/matters/{matterId}` | `legal_matter_v1` |
| POST | `legal/matters/{matterId}/decision` | `legal_decision_v1` |
| GET | `transactions` | `transactions_v1` |
| GET | `subscriptions` | `subscriptions_v1` |
| GET | `subscriptions/events` | `subscription_events_v1` |
| GET | `counts` | `counts_v1` |
| GET | `/api/hub/plans` | `plans_v1`, same body, checked with `HUB_API_KEY` for the MYHitch hub |

## `ping_v1`

`data: { ok: true }`.

## `plans_v1`

`data`: `platform` (`nexus`), `platformName` (`MYHitch Nexus`), `catalogueVersion` (first 16 hex of the SHA-256 of `items`: changes whenever any item changes, in code or in the database), `changedAt` (latest `effectiveFrom` that has started), `items[]`, `promoCodes[]` (always empty: Nexus has no promo codes), `switchable`. `meta.stripeChecked` is `false`: plans are billed with inline Stripe `price_data`, there is no Stripe Price to read, so every item's `stripe` is `null`.

Every item has: `id`, `kind`, `name`, `description`, `country` (`AU`), `currency` (`AUD`), `basis`, `interval`, `amountCents`, `rateBp`, `unit`, `minCents`, `maxCents` (null), `tax` (`gst_included`), `trialDays` (0), `features[]`, `limits`, `effectiveFrom`, `status`, `termsUrl` (`<site>/terms/`), `soldVia[]`, `storeProductIds[]` (empty), `stripe` (null).

| id | kind | basis | Source |
|---|---|---|---|
| `free`, `creator` | plan | free | `src/lib/planCatalog.ts` `PLAN_TEXT` |
| `premium_month`, `premium_year`, `family_month`, `business_month`, `business_year` | plan | period | `PLAN_CATALOG` prices (cents), `PLAN_TEXT` wording. The pricing page, checkout and this endpoint read the same constant. |
| `enterprise` | plan | quote | Priced per organisation (`organizations.enterprise_price_minor`) |
| `commission_purchase_rental`, `commission_ppv`, `commission_ad_revenue` | commission | percent | `commission_rates`, the rate in effect now (`rateBp` = percent × 100) |
| `commission_membership` | commission | percent | `commission_rates`; `status: legacy` (channel memberships are retired) |
| `tip_platform_fee` | commission | percent | 10% set in `tipping.ts` (`TIP_PLATFORM_FEE_BP`) |

Per-video rent/buy/PPV prices are set by each creator (`video_pricing`), not by MYHitch, so they are not items; MYHitch's share of them is the commission items.

`switchable`: `{ commission_purchase_rental: ["rateBp"], commission_ppv: ["rateBp"], commission_ad_revenue: ["rateBp"] }`, every other item `[]`.

## `plan_change_v1`

Body and answer exactly as the standard. On Nexus:

- `update` of `rateBp` on a switchable commission: **applied for real**. A new `commission_rates` row is written from `effectiveFrom` (never earlier than now, so no past sale is re-priced). Later `effectiveFrom`: `status: scheduled`; it takes effect at that time by itself (every sale picks the rate in effect at its own time), and the GET answers `applied` from then. `rateBp` must be a whole percent (a multiple of 100) from 0 to 10000, else `invalid_value`.
- Any change to a plan (price, name, features), to `tip_platform_fee`, any `add` or `retire`: `refused`, `needs_development` (prices and wording are code, billed through Stripe inline prices).
- `commission_membership`: `not_active`. Unknown item: `unknown_item`; a field that isn't a `plans_v1` field: `unknown_field`.
- `affectedCustomers` is 0 (a commission is per sale), `manualSteps` `[]`. Kept in `nexboard_plan_changes`; the same `changeId` with other details is a `400`.

## Legal documents

`POST legal/documents` (`legal_document_v1`): checked (`hash_mismatch`, `version_exists`, `invalid_body`, `unknown_country`, `unknown_language`), then kept for good in `legal_document_versions` (a database trigger refuses any update or delete). `data`: `sendId`, `documentId`, `version`, `status` (`stored`, `scheduled`, `live`, `refused`), `pageUrl`, `refusal`.

Nexus shows documents whose `platform` is `nexus` or `group` (or `group: true`), country `AU`, language `en`; any other is `stored`. Pages: `terms_of_use` at `/terms/`, `privacy_policy` at `/privacy/`, `community_guidelines` at `/community-guidelines/`, every other type at `/legal/{documentId}/`; `/legal/` lists them all. Each page shows the live version (highest version whose `effectiveFrom` has passed), its version number and effective date, rendered as Markdown with no HTML. Until one is live, `/terms/`, `/privacy/` and `/community-guidelines/` say the document is being prepared.

`GET legal/documents` (`legal_documents_v1`): `documents[]` (`documentId`, `platform`, `type`, `title`, `country`, `language`, `versions[] {version, sha256, effectiveFrom, receivedAt}`, `liveVersion`, `liveSha256`, `scheduledVersion`, `pageUrl`), `handTyped[] {path, title}`: the three fixed pages while they show "being prepared", and the copyright claim form's typed declarations until a `copyright_policy` is live. Hard cap 500.

`POST legal/notices/run` (`legal_notices_run_v1`): the notice of a change. A scheduled job calls it (Nexus has no scheduler); storing a document never sends mail. A version is due when Nexus shows it, `noticeDays > 0`, it has a `summaryOfChanges` and its `effectiveFrom` has not passed. Every account made before the version arrived and not closed (for `creator_agreement` and `media_licensing`, only accounts with a role other than viewer) is emailed `summaryOfChanges`, the date and the page, once per address per version. `legal_notices` records each address (`sending`, `sent`, `failed`); a row is claimed before its email goes, so a retry or two runs at once never email twice; failed sends retry up to 5 times; 200 a run. `data`: `{ versions, sent, failed, late, waiting }`. **Nexus has no email provider yet**: `sendNoticeEmail` in `src/lib/server/legalNotices.ts` is the one place to wire one; until then nothing is sent or recorded and `waiting` counts the accounts still to be told.

Plan-change notices (`existingCustomers: "move_at_renewal"`) do not apply: the only changes Nexus applies are commission rates, charged per sale, so no customer renews onto anything.

`GET legal/acceptances` (`legal_acceptances_v1`): `items[]` `{ documentId, version, accountsInScope, accepted, pending, lastAcceptedAt }` for each started version of a shown document whose `acceptance` isn't `none`. In scope: accounts not closed, created at or after `effectiveFrom` (or every account for `everyone_at_next_sign_in`); `creator_agreement` and `media_licensing` only accounts with a role other than viewer. Only the live version has `pending`.

Where acceptances are recorded (`legal_acceptances`, which now holds `document_id`, `version`, `sha256`, `place`; never deleted, no foreign key to the account):

- Sign-up (`/api/auth/register`, Google sign-up): every live shown document that asks for acceptance, `place: sign_up` (creator agreement and media licensing only for a role other than viewer). The sign-up box links the terms, privacy policy, guidelines and `/legal/`. While NexBoard has sent no terms/privacy or guidelines, the old placeholder rows (`pending-legal-text`) are recorded as before.
- `POST /api/account/guidelines`: the live guidelines, `place: sign_in`.
- Not built yet: asking existing accounts again at their next sign-in for an `everyone_at_next_sign_in` version, and notices `noticeDays` before a change. Those accounts show as `pending`.

## Legal matters

Read from what the admin pages already handle:

| matterId | Source | kind | status |
|---|---|---|---|
| `copyright:<uuid>` | `copyright_cases` | `copyright_claim` | open / escalated: `open`; counter-notice received: `waiting` (`dueAt` = end of the counter-notice window); upheld / rejected / restored: `closed` |
| `report:<uuid>` | `moderation_queue`, queues `reported` and `live-incident` | `child_safety_report` when a reason is `child-safety` (risk `urgent`), else `complaint` | open / escalated: `open`; actioned / dismissed: `closed` |

A matter with a decision from NexBoard that is not closed yet is `decided`. `summary` names only the kind of thing and the report reasons (fixed codes), never a person or what they wrote. `subject`: `video` (content, live, copyright), `account` (channel), `campaign`, or `other` (comment).

`GET legal/matters?status=open|all&since=&limit=&offset=` (`legal_matters_v1`): `items[]` with `matterId`, `kind`, `status`, `openedAt`, `updatedAt`, `dueAt`, `dueReason`, `risk`, `summary`, `subject {type, id}`, `actions[]`, `decisionId`; newest change first; `all` adds those closed in the last 90 days. `meta.total`.

`GET legal/matters/{matterId}` (`legal_matter_v1`, personal details allowed): the item plus `parties[] {role, name, accountId}` (copyright: claimant name and organisation, the creator's channel; report: the channel; who reported is not recorded), `statements[] {at, role, text}` (claim and counter-notice; each report's note), `evidence[]` (empty: Nexus stores none), `history[] {at, step}` (the audit log for the case), `amountCents`/`currency` (null).

`POST legal/matters/{matterId}/decision` (`legal_decision_v1`): kept in `legal_matter_decisions`, once per `decisionId`. Carried out by Nexus itself (`carried_out`): copyright `uphold`, `reject`, `restore_content` (the admin copyright decision, with its strike and suspension rules), and `remove_content` on a reported video or comment. Every other action is `in_progress` with `manualSteps` naming what an admin does where. Each decision is written to the audit log (admin **Audit logs** page, actor "MYHitch Legal (NexBoard)", action `legal.decision.<action>`), with what is still to do. Refused: `matter_closed`, `action_not_allowed`.

## Revenue

Every amount is minor units in the row's `currency` (AUD now; some early test-mode rows are GBP: the currency is reported per row, never converted). Nexus records no tax split and no payment-company charge, so `taxCents` and `processingCents` are `0` and `processingPaidBy` is `myhitch` (charges are on MYHitch's own Stripe account). `country` is `AU`.

### `transactions_v1` (`?since=&limit=&offset=`, oldest first by `recordedAt` then `id`)

All fields of the standard. `grossCents = feeCents + taxCents + thirdPartyCents` on every row.

| id | Source | fee / third party | itemId |
|---|---|---|---|
| `entitlement:<id>` | card rent/buy/PPV (`entitlements`) | commission in effect at the sale / the creator | `commission_purchase_rental` or `commission_ppv`, `rateBp` |
| `entitlement-refund:<id>` | an entitlement marked `refunded` | fee back in proportion. Nexus keeps no refund time for it, so `occurredAt` is the sale's | as the sale |
| `wallet:<quoteId>` | rent/buy paid from the MYHitch Wallet (`hub_wallet_orders`), `soldVia: wallet` | `platform_fee_minor` / the business | `commission_purchase_rental` |
| `wallet-refund:<quoteId>` | a refunded wallet order, at `refunded_at` | fee back in full | as the sale |
| `subscription-payment:<id>` | a paid plan invoice (`subscription_payments`) | all MYHitch's / 0 | `<plan>_<interval>` or `enterprise`, `amountCents`, `subscriptionId` |
| `membership:<id>` | retired channel memberships (`membership_payments`) | membership commission / the channel | `commission_membership` |
| `tip:<id>`, `tip-refund:<id>` | tips and patron payments (`creator_tips`, completed / refunded) | `platform_fee_cents` / the creator | `tip_platform_fee` |

Not reported: ad impressions (advertisers are not charged through Nexus, so no money moves), creator payouts (money out, not a sale), and refunds or disputes made by hand in Stripe (Nexus doesn't record them).

### `subscriptions_v1` (`?limit=&offset=`, by `id`)

`id`, `accountId`, `itemId`, `status` (Nexus `active` → `active`, or `cancelling` when it ends at the period end; `past_due` → `past_due`; `cancelled` → `ended`; never-paid `incomplete` ones are left out), `amountCents`, `currency`, `interval`, `startedAt`, `currentPeriodEnd`, `endedAt` (the `ended` event's time), `country`, `soldVia` (`stripe`).

### `subscription_events_v1` (`?since=&limit=&offset=`, oldest first by `recordedAt` then `id`)

`id`, `subscriptionId`, `event`, `itemId`, `previousItemId`, `amountCents`, `currency`, `occurredAt`, `recordedAt`, from `subscription_events`, written by the trigger `subscriptions_record_events` on every insert or update of `subscriptions`:

| Change to the row | event |
|---|---|
| inserted active / past_due, or `incomplete` → active / past_due | `started` |
| → `cancelled` | `ended` |
| active → past_due / past_due → active | `payment_failed` / `payment_recovered` |
| plan, interval or price changed | `upgraded` (monthly equivalent same or higher) or `downgraded`, with `previousItemId` |
| otherwise `current_period_end` moved later while active | `renewed` |
| `cancel_at_period_end` became true | `cancel_requested` |

The migration backfills, for subscriptions that existed before it: `started` at `created_at`, `cancel_requested` for a pending cancellation and `ended` for a cancelled one (both at `updated_at`).

## Accounts and sign-ups

### `counts_v1` (`?from=&to=`, Sydney days, both included)

`from`/`to` are `YYYY-MM-DD`; without `to`, today in Sydney; without `from`, the 30 days ending at `to`. A bad day, `from` after `to`, or more than 400 days apart: `400`. The envelope adds `range: { from, to }`; `meta.measures` is `["end_users", "business_accounts"]`. `data[]`: `{ day, country, measure, n }`, only `n > 0`, ordered by `day`, `measure`, `country` (null last). Counts only, never an account.

Each sign-up opens an account, and every one but an app viewer's also opens a channel (`organizations` with an owner `memberships` row): a viewer gets a creator-type channel for short clips. So each sign-up counts once, by the roles the account holds now (`account_roles`):

| measure | Counts | day | country |
|---|---|---|---|
| `end_users` | `accounts` with no channel role (`creator`, `business`, `advertiser`, `producer`, `education`, `organisation`): viewers who signed up on Nexus, with Google, or through the MYHitch app | `accounts.created_at` | `accounts.country` |
| `business_accounts` | channels (`organizations`) owned by an account with a channel role, or of any type but `creator`: creators, businesses, enterprise, education, government and non-profit, and businesses signed in from the Business Portal. A viewer's clip channel is not one. | `organizations.created_at` | `organizations.country` |

`day` is the Sydney day of `created_at`. `country` is what the person picked at sign-up (ISO two-letter, upper-cased; for a channel, the channel's, else its owner's). Without one, `AU` if the account gave an 11-digit ABN or a contact mobile starting `+61` on a channel it owns (`organization_verification`); otherwise null (Google sign-ups and app viewers often record none). Never from an IP address, never a default. Left out (`TEST_OR_STAFF_EMAIL` in `countRules.ts`, lower-cased email): domains `example.com/net/org`, `test.com`, `mailinator.com`, `yopmail.com`, `nexus-test.io`; domains ending `.test`, `.example`, `.invalid`, `.localhost`; `+test` in the local part; staff at `myhitch.com.au`; staff roles (`moderator`, `finance-admin`, `super-admin`); and channels with no owner (the seeded demo catalogue). Closed accounts (`status` `closed`; the app never deletes an account) still count on the day they opened. An account given a channel role later moves from `end_users` to `business_accounts` (on the day its channel opened). Not reported: `verified_users` and `app_downloads` (the hub reports those).

## Environment

`NEXBOARD_API_KEY` (this API), `HUB_API_KEY` (already set for the hub; also `/api/hub/plans`), `NEXT_PUBLIC_SITE_URL` (page URLs).
