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
| Code | Routes `src/app/api/nexboard/**`; shared check `src/lib/server/nexboard.ts`; rules (pure, tested) `src/lib/nexboard/*.ts`; database reads `src/lib/server/nexboard{Plans,Legal,Revenue,Terms,Admin}.ts`, `legalDocuments.ts` (counts: in its route). |
| Tables | `supabase/migrations/20261216150000_nexboard_standard.sql`, `20261219090000_nexboard_account_terms.sql`, `20261227000001_nexboard_plan_prices.sql`, `20270101000001_earning_pool.sql` (apply each before deploying the code that uses it). |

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
| GET | `business-accounts` | `business_accounts_v1` |
| POST | `business-accounts/{accountId}/terms` | `account_terms_v1` |
| GET | `business-accounts/{accountId}/terms/{termsId}` | `account_terms_v1` |
| GET | `review-queue` | `nexus_review_queue_v1` |
| POST | `reviews/{type}/{id}` | `nexus_review_decision_v1` |
| POST | `accounts/{accountId}/status` | `account_status_v1` |
| GET | `live` | `live_streams_v1` |
| POST | `live/{id}/intervention` | `live_intervention_v1` |
| GET / POST | `earnings/settings` | `earning_pool_settings_v1` |
| GET | `earnings/periods` | `earning_periods_v1` |
| POST | `earnings/periods` | `earning_period_v1` |
| GET | `earnings/periods/{period}` | `earning_period_v1` |
| POST | `earnings/periods/{period}/finalize` | `earning_period_v1` |
| GET | `/api/hub/plans` | `plans_v1`, same body, checked with `HUB_API_KEY` for the MYHitch hub |

## `ping_v1`

`data: { ok: true }`.

## `plans_v1`

`data`: `platform` (`nexus`), `platformName` (`MYHitch Nexus`), `catalogueVersion` (first 16 hex of the SHA-256 of `items`: changes whenever any item changes, in code or in the database), `changedAt` (latest `effectiveFrom` that has started), `items[]`, `promoCodes[]` (always empty: Nexus has no promo codes), `switchable`. `meta.stripeChecked` is `false`: plans are billed with inline Stripe `price_data`, there is no Stripe Price to read, so every item's `stripe` is `null`.

Every item has: `id`, `kind`, `name`, `description`, `country` (`AU`), `currency` (`AUD`), `basis`, `interval`, `amountCents`, `rateBp`, `unit`, `minCents`, `maxCents` (null), `tax` (`gst_included`), `trialDays` (0), `features[]`, `limits`, `effectiveFrom`, `status`, `termsUrl` (`<site>/terms/`), `soldVia[]`, `storeProductIds[]` (empty), `stripe` (null).

| id | kind | basis | Source |
|---|---|---|---|
| `free`, `creator` | plan | free | `src/lib/planCatalog.ts` `PLAN_TEXT` |
| `premium_month`, `premium_year`, `family_month`, `business_month`, `business_year` | plan | period | The price in effect (`src/lib/server/planPrices.ts`): the newest `plan_prices` row NexBoard set whose `effective_from` has passed, else `PLAN_CATALOG`. `effectiveFrom` is that row's. `PLAN_TEXT` wording. The pricing page, checkout, the MYHitch app (`/api/hub/plans`) and this endpoint read the same price. |
| `enterprise` | plan | quote | Priced per organisation (`organizations.enterprise_price_minor`) |
| `commission_purchase_rental`, `commission_ppv`, `commission_ad_revenue` | commission | percent | `commission_rates`, the rate in effect now (`rateBp` = percent × 100) |
| `commission_membership` | commission | percent | `commission_rates`; `status: legacy` (channel memberships are retired) |
| `tip_platform_fee` | commission | percent | 10% set in `tipping.ts` (`TIP_PLATFORM_FEE_BP`) |

Per-video rent/buy/PPV prices are set by each creator (`video_pricing`), not by MYHitch, so they are not items; MYHitch's share of them is the commission items.

`switchable`: `{ commission_purchase_rental: ["rateBp"], commission_ppv: ["rateBp"], commission_ad_revenue: ["rateBp"] }`, every other item `[]`.

## `plan_change_v1`

Body and answer exactly as the standard. On Nexus:

- `update` of `rateBp` on a switchable commission: **applied for real**. A new `commission_rates` row is written from `effectiveFrom` (never earlier than now, so no past sale is re-priced). Later `effectiveFrom`: `status: scheduled`; it takes effect at that time by itself (every sale picks the rate in effect at its own time), and the GET answers `applied` from then. `rateBp` must be a whole percent (a multiple of 100) from 0 to 10000, else `invalid_value`.
- `update` of `amountCents` on a plan with a fixed price (`premium_month`, `premium_year`, `family_month`, `business_month`, `business_year`): **applied for real**. A new `plan_prices` row from `effectiveFrom` (never earlier than now); from then the pricing page, every page that names the price, checkout, the app and `plans_v1` all use it. A later `effectiveFrom` is `scheduled` and starts by itself. `amountCents` must be whole cents from 100 to 1000000 ($1 to $10,000), else `invalid_value`. Billed with inline Stripe `price_data`, so nothing changes in Stripe for new customers.
  - `existingCustomers: keep` (the default): existing subscribers keep the price they pay.
  - `existingCustomers: move_at_renewal`: every subscriber on that plan and interval (not those already cancelling) is listed in `nexboard_plan_moves` and emailed (Resend, `planMoveMail`: old and new price, the earliest day it applies, a link to cancel). 30 days after their email, and never before the price starts, their Stripe subscription is changed with `proration_behavior: none`, so the new price is billed from their next renewal (with the business's own terms, if any). A failed email is tried again up to 5 times; nobody moves before being told. A subscription that ended or changed plan meanwhile is left alone. Nexus has no scheduler: emails and moves run at each `GET plans`, `GET plans/changes/{changeId}` and `POST plans/changes`. `affectedCustomers` counts them; with no email key `manualSteps` says how many haven't been told.
  - Business terms that end later reset a subscription to the list price in effect then.
- Any other change to a plan (name, features, `trialDays`, Enterprise), to `tip_platform_fee`, any `add` or `retire`: `refused`, `needs_development` (wording is code).
- `commission_membership`: `not_active`. Unknown item: `unknown_item`; a field that isn't a `plans_v1` field: `unknown_field`.
- `affectedCustomers`: 0 for a commission (per sale) or a `keep` price change. Kept in `nexboard_plan_changes`; the same `changeId` with other details is a `400`.

## Legal documents

`POST legal/documents` (`legal_document_v1`): checked (`hash_mismatch`, `version_exists`, `invalid_body`, `unknown_country`, `unknown_language`), then kept for good in `legal_document_versions` (a database trigger refuses any update or delete). `data`: `sendId`, `documentId`, `version`, `status` (`stored`, `scheduled`, `live`, `refused`), `pageUrl`, `refusal`.

Nexus shows documents whose `platform` is `nexus` or `group` (or `group: true`), country `AU`, language `en`; any other is `stored`. Pages: `terms_of_use` at `/terms/`, `privacy_policy` at `/privacy/`, `community_guidelines` at `/community-guidelines/`, every other type at `/legal/{documentId}/`; `/legal/` lists them all. Each page shows the live version (highest version whose `effectiveFrom` has passed), its version number and effective date, rendered as Markdown with no HTML. Until one is live, `/terms/`, `/privacy/` and `/community-guidelines/` say the document is being prepared.

`GET legal/documents` (`legal_documents_v1`): `documents[]` (`documentId`, `platform`, `type`, `title`, `country`, `language`, `versions[] {version, sha256, effectiveFrom, receivedAt}`, `liveVersion`, `liveSha256`, `scheduledVersion`, `pageUrl`), `handTyped[] {path, title}`: the three fixed pages while they show "being prepared", and the copyright claim form's typed declarations until a `copyright_policy` is live. Hard cap 500.

`POST legal/notices/run` (`legal_notices_run_v1`): the notice of a change. A scheduled job calls it (Nexus has no scheduler); storing a document never sends mail. A version is due when Nexus shows it, `noticeDays > 0`, it has a `summaryOfChanges` and its `effectiveFrom` has not passed. Every account made before the version arrived and not closed (for `creator_agreement` and `media_licensing`, only accounts with a role other than viewer) is emailed `summaryOfChanges`, the date and the page, once per address per version. `legal_notices` records each address (`sending`, `sent`, `failed`); a row is claimed before its email goes, so a retry or two runs at once never email twice; failed sends retry up to 5 times; 200 a run. `data`: `{ versions, sent, failed, late, waiting }`. **Nexus has no email provider yet**: `sendNoticeEmail` in `src/lib/server/legalNotices.ts` is the one place to wire one; until then nothing is sent or recorded and `waiting` counts the accounts still to be told.

Plan-change notices (`existingCustomers: "move_at_renewal"`) are sent by the plan change itself (see `plan_change_v1`), not by this run.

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
| `entitlement:<id>` | card rent/buy/PPV (`entitlements`) | the rate stored on the sale (`platform_fee_bp`: the business's own terms, else the catalogue's then; older sales: commission in effect at the sale) / the creator | `commission_purchase_rental` or `commission_ppv`, `rateBp` |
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

## Business accounts and their own terms

### `business_accounts_v1` (`?limit=&offset=`, by `accountId`)

A business is an **account** (`accountId` = `accounts.id`, the same id `subscriptions_v1.accountId` uses) that owns (`memberships.org_role = 'owner'`) a channel of a business type (`business`, `government`, `education`, `non_profit`, ...), or a creator channel while it holds a selling role: the `counts_v1` `business_accounts` rule, with test and staff accounts left out the same way. One row per account, however many channels it owns.

| Field | On Nexus |
|---|---|
| `portalUserId` | `accounts.auth0_user_id` (the Auth0 `sub`), null when the account never signed in through Auth0 |
| `emailHash` | SHA-256 of the channel's `business_email`, else the account's email, trimmed and lower-cased |
| `name`, `legalName`, `abn` | of the first channel it owns (business types first): `organizations.name`; `organization_verification.legal_entity_name` (else the ABN Lookup entity name); its ABN when 11 digits |
| `country` | the `counts_v1` rule (channel, account, ABN, `+61` mobile) |
| `status` | `accounts.status` (`active`, `pending`, `suspended`, `closed`) |
| `createdAt` | when that channel opened |
| `subscriptions[]` | the account's `subscriptions_v1` rows not `ended`. `listAmountCents`: `PLAN_CATALOG` price (Enterprise: the price agreed for its organization); `amountCents`: list x (1 + `subscriptionAdjustBp`/10000) while terms adjust it, else what Stripe charges. `renewsAt` null when `cancelling`. |
| `fees[]` | every active percent fee of `plans_v1`: `commission_purchase_rental`, `commission_ppv`, `commission_ad_revenue`, `tip_platform_fee`. `rateBp` is the business's own when its terms set one. |
| `terms` | the latest terms in effect now, with the fee and adjustment that apply; null when nothing special applies |

`meta.termsSupported`: `{ fee: true, subscription: true }`. Every Nexus subscription is billed on Nexus's own Stripe (also in the MYHitch app), so none is refused `not_supported` for being an App Store or Google Play one, and none is billed through the Business Portal.

### `account_terms_v1`

`POST business-accounts/{accountId}/terms`, `GET business-accounts/{accountId}/terms/{termsId}`: body and answer exactly as the standard. Kept in `nexboard_account_terms`, once per `termsId` (the same `termsId` with other details is a `400`).

- **Refused**: `unknown_account` (not a business above), `invalid_value` (no fee and no adjustment, a fee that is not exactly one of `rateBp`/`amountCents`/`reset`, `rateBp` not 0 to 10000, `subscriptionAdjustBp` not a whole number from -10000 to 10000, `effectiveUntil` not after the start), `not_supported` for `fee.amountCents` (every Nexus fee is a percentage).
- **Start**: `effectiveFrom`, never earlier than when Nexus receives the terms (so no past sale or renewal is re-priced). A later `termsId` replaces an earlier one from its own `effectiveFrom`, for what it sets: one that sends only a fee keeps the earlier subscription adjustment, and the other way round.
- **Fee**: applied at every sale from `effectiveFrom` to `effectiveUntil`, by the business's channels: card and MYHitch Wallet rent/buy/PPV (`commerce.ts` `grantEntitlement`, `commissions.ts` `splitVideoSale`), tips and patron payments (`tipping.ts`), ad revenue shares (`adsServing.ts`). The rate used is kept on the sale (`entitlements.platform_fee_bp`, `creator_tips.platform_fee_bp`, the fee already stored on wallet orders and ad impressions), so `transactions_v1.rateBp` and the creator's balance show it and later terms never change a past sale. `status` `applied` as soon as it starts.
- **Subscription**: when the terms start, every running plan subscription of the account is changed in Stripe with `proration_behavior: none`, so the new price is billed from its next renewal. A discount is a shared `percent_off`, `duration: forever` coupon (`nexus_terms_off_<bp>`); an increase is an inline price for this business at list x (1 + adj/10000), rounded to the cent. At `effectiveUntil`, or with later terms of 0, the coupon is removed and the list price restored. A subscription the business starts or changes while terms apply is priced with them. `status` stays `scheduled` until Stripe has been changed.
- **When**: Nexus has no scheduler, so a start or end that falls later is applied at the next `GET business-accounts`, the next `GET .../terms/{termsId}` of that business, or its next `POST`. A Stripe failure is logged and retried at the next of those.
- **Notice**: `notice: true` sends the business (its channel's business email, else the account's) the new terms through the legal notices' sender (`legalNotices.ts` `sendNoticeEmail`). Nexus has no email provider yet, so it is logged instead, `noticeSentAt` stays null, and `manualSteps` says to send it.

## Admin decisions

MYHitch runs Nexus admin from NexBoard; nobody signs in to Nexus admin to do it. These endpoints let NexBoard make the decisions only the Nexus admin pages could make before. Nexus carries each one out with the same code the admin pages use (`src/lib/server/nexboardAdmin.ts`), and writes it to the admin **Audit logs** page as actor "MYHitch (NexBoard)". Rules: `src/lib/nexboard/adminRules.ts`, tested in `tests/nexboard-admin.test.mjs`.

Already through NexBoard elsewhere: reports and copyright claims (legal matters), commission rates (plan changes), business fees and prices (account terms). Payouts need no decision: Stripe pays them, and the admin pages only show them. Refunds stay with the admin Finance page, because they move money.

A decision Nexus can't carry out is a `200` with `status: "refused"` and a `refusal` code, like `legal_decision_v1`. A `400` is a body that isn't a decision; a `404` is an unknown item, type, account or stream (or an id that isn't one). Only an item still waiting is decided, so a retried call never decides twice: it comes back `refused`, `not_waiting`.

### `nexus_review_queue_v1` (`GET review-queue`)

`data.items[]`, oldest first within each type, at most 500 of each; `meta.total`. Each item: `type`, `id`, `fingerprint` (md5 of type, id, title and fields: changes when the item does), `title`, `channel {id, name}` (null when there is none), `submittedAt`, `priority` (`low`, `normal`, `high`, `urgent`), `decisions[]` (what may be sent for it), `fields`:

| type | Waiting when | fields |
|---|---|---|
| `moderation` | an open `moderation_queue` item in queue `pending-review` (a held comment, a video or a live stream sent for review) | `kind` (`video`, `comment`, `live`), `targetId`, `videoTitle`; for a comment also `text` and `heldReason` (the one place a person's own words are sent: the comment can't be judged without them) |
| `campaign` | an ad campaign with `status = 'pending'` | `objective`, `budgetCents`, `currency`, `startDate`, `endDate`, `creatives`, `creativesWithAsset` |
| `organisation` | a channel with `verification_status = 'pending'` | `organisationType`, `legalName`, `tradingName`, `entityType`, `country`, `abnCheck` (the ABN Lookup result), `abnRegisteredName`. Never the ABN itself. |
| `enterprise` | a channel with `enterprise_status = 'pending'` | `country` |

### `nexus_review_decision_v1` (`POST reviews/{type}/{id}`)

Body: `{ status: "approved" | "rejected", reasons: [...] }`. `reasons`: up to 10 sentences of up to 500 characters; at least one for a rejection. They are kept with the decision.

- `moderation`: optional `action`, which must go with `status`: `approve` (approved); `reject`, `remove`, `restrict`, `age-restrict`, `request-changes` (rejected). Default `approve` / `reject`. Optional `issueStrike: true` on a rejection gives the owner a community strike (the admin strike ladder, which suspends at its limit). A live stream takes `approve`, `remove` or `age-restrict` only, else `refused`, `not_supported`.
- `campaign`: approved starts it and approves every ad with an uploaded file; with none, `refused`, `no_creative_with_asset`. Rejected stops it.
- `organisation`: approved = verified, rejected = verification rejected.
- `enterprise`: approved needs `priceCents` (whole cents above 0) and `interval` (`month` or `year`). The channel becomes Enterprise, awaiting the customer's payment of that price; rejected closes the application.

`data`: `{ status: "carried_out", type, id, decision, auditId? }` or `{ status: "refused", type, id, refusal, message }`.

### `account_status_v1` (`POST accounts/{accountId}/status`)

Body `{ status: "suspended" | "active", reason }` (reason 8 to 1000 characters). Suspending ends every session of the account at once; `active` lifts a suspension. `data`: `{ status: "carried_out", accountId, accountStatus }`, or `refused` with `staff_account` (a MYHitch staff account: changed from Nexus admin only) or `closed_account`. `accountId` is the one in `business_accounts_v1`, `subscriptions_v1` and legal matter parties.

### `live_streams_v1` (`GET live`)

`data.items[]`, streams live now or scheduled, live first, at most 500: `id`, `title`, `status`, `channel {id, name}`, `scheduledStart`, `startedAt`, `chatEnabled`, `minAgeRating`, `openIncidents` (open reports on it, which come through legal matters). `meta.total`.

### `live_intervention_v1` (`POST live/{id}/intervention`)

Body `{ action, reason }` (reason 8 to 1000 characters). `action`: `terminate` (ends it), `disable-chat`, `age-gate` (18+), `warn` (a notification to the channel's members with the reason). The same actions as the admin Live page, through the same code. `data`: `{ status: "carried_out", streamId, action }`, or `refused`, `not_live` for a stream that already ended.

## MYHitch earnings pool

Each month a share of MYHitch's income is paid to earning channels for their songs, videos and films (the MYHitch Monetisation System). Maths: `src/lib/earningPool.ts` (tested in `tests/earning-pool.test.mjs`). Database: `src/lib/server/earningPool.ts`. Tables: `20270101000001_earning_pool.sql`.

- **Pool** = MYHitch income for the month ÷ `ratio` (1,000,000 : 1 by default), rounded down to whole cents. A$1,000,000 gives A$1.00.
- **Score** per title = views/all views × 40% + watch time/all × 25% + follows/all × 15% + likes/all × 10% + comments/all × 10%. A factor nobody scored in that month adds nothing.
- **Share** = score × the title's multiplier (song 1.0, video 1.2, film 2.0), over the sum for every title. The whole pool is paid out, in whole cents that add up exactly (largest remainder). With no activity, nothing is paid.
- **Counted** over the month's Sydney days, for published titles of channels that can earn (someone on the channel holds an earning role, as everywhere on Nexus). Views: each viewer once per title per day. Watch time: seconds actually played. Follows: follows made from the title's page. Likes: likes made that month, if they still stand. Comments: published comments made that month. The channel's own people never count on their own titles.
- **Content types**: `music` is a song, `film` and `documentary` are films, everything else (podcasts too) is a video.

### `earning_pool_settings_v1` (`GET` / `POST earnings/settings`)

`data`: `{ ratio, weightsBp: { views, watchTime, follows, likes, comments }, multipliers: { song, video, film }, currency: "AUD", updatedAt }`. Weights are basis points (100 = 1%). POST sends the same fields (`currency` and `updatedAt` are ignored). The weights must add up to 10000, each 0 to 10000. The multipliers are 0 to 100 with up to two decimals, and the ratio is a whole number from 1. Otherwise `400` says why. The new settings are used for every month worked out from then on. A month keeps the settings it was worked out with (`period.settings`).

### `earning_period_v1` (`POST earnings/periods`, `GET earnings/periods/{period}`, `POST earnings/periods/{period}/finalize`)

POST body: `{ period: "2026-12", income: { amountCents, currency: "AUD" } }`, where `amountCents` is MYHitch's income for that month in whole cents. The month must have ended (Sydney). It is worked out as a **draft**. Sending it again while it is a draft works it out again with the new income and today's settings. Once final, it can't be changed (`400`).

`data`: `{ period, items[] }`.

- `period`: `{ period, startsOn, endsOn` (the day after the month) `, status: draft|final, incomeMinor, currency, ratio, settings, poolMinor, allocatedMinor, titles, channels, calculatedAt, finalizedAt }`.
- `items[]`: one per title with activity: `{ videoId, channelId, title, contentGroup: song|video|film, views, watchSeconds, follows, likes, comments, score` (0 to 1, before the multiplier) `, multiplier, share` (0 to 1 of the pool) `, amountMinor }`.

`finalize` makes a draft final. From then each channel's amount is in its Revenue (a line "MYHitch earnings pool, December 2026", no commission), in its available balance for Stripe Connect withdrawals, and in `payoutsDueMinor`. Finalising a final month answers it as it is. An unknown month is `404`.

### `earning_periods_v1` (`GET earnings/periods`)

`data: { periods[] }`, each a `period` as above, newest first.

## Environment

`NEXBOARD_API_KEY` (this API), `HUB_API_KEY` (already set for the hub; also `/api/hub/plans`), `NEXT_PUBLIC_SITE_URL` (page URLs).
