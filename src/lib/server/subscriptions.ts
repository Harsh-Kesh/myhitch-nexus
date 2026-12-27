// Server-only. Real subscription plans — Nexus Premium, Family and Business — per the
// client's pricing model (2026-09-20). Replaces the single hardcoded "Nexus Premium"
// plan; channel memberships and per-video rent/buy/PPV are retired (see this migration's
// own header comment, 20260920000002_pricing_plans.sql) since neither appears in that
// model — every video is either Free or requires a paid plan. Same
// STRIPE_SECRET_KEY/StripeNotConfiguredError pattern as commerce.ts.
import "server-only";
import type Stripe from "stripe";
import { query, queryOne } from "./db";
import { getStripe, StripeNotConfiguredError } from "./stripeClient";
import { emitNotification } from "./notifications";
import { invoiceClientSecret } from "./appPayments";
import { SITE_URL } from "@/lib/utils";
import { PLAN_CATALOG, type BillingInterval, type PlanId } from "@/lib/planCatalog";
import { loadAccountTerms } from "./commissions";
import { adjustedCents, termsAt } from "@/lib/nexboard/termsRules";
import { planPriceMinor } from "./planPrices";

// Plans live in @/lib/planCatalog; the price in effect is planPriceMinor() (NexBoard sets
// it, server/planPrices.ts). PLAN_CATALOG is re-exported so existing imports keep working.
export { PLAN_CATALOG, type BillingInterval, type PlanId } from "@/lib/planCatalog";

export type StartOrChangePlanResult =
  | { outcome: "checkout_required"; url: string }
  | { outcome: "changed"; plan: PlanId; currentPeriodEnd: string | null }
  | { outcome: "already_subscribed" }
  | { outcome: "invalid_interval" };

/** A subscription-item update's `price_data.product` takes a real Stripe Product id —
 * unlike a Checkout Session line item, there's no inline `product_data` shorthand for it
 * — so a real plan change needs one stable product per plan to reference. Created once
 * (a fixed, deterministic id per plan) and reused forever; `resource_missing` on the
 * first real change for a given plan is the only time this ever calls
 * `products.create()`. */
async function getOrCreatePlanProduct(plan: PlanId): Promise<string> {
  const productId = `nexus_plan_${plan}`;
  try {
    await getStripe().products.retrieve(productId);
  } catch (err) {
    if ((err as { code?: string }).code !== "resource_missing") throw err;
    await getStripe().products.create({ id: productId, name: PLAN_CATALOG[plan].productName });
  }
  return productId;
}

// --- A business's own terms (NexBoard account_terms_v1) ------------------------------
// The subscription adjustment in the account's terms (nexboard_account_terms, read by
// termsAt()): an increase is billed as the list price x (1 + adjustBp / 10000), rounded to
// the cent, through inline price_data (a Stripe Price made for this business); a discount
// is a shared `percent_off`, `duration: forever` coupon on the subscription, so the plan's
// list price stays the same for everyone else.

/** The coupon for `offBp` basis points off, made once and reused by every business on it. */
async function termsCoupon(offBp: number): Promise<string> {
  const id = `nexus_terms_off_${offBp}`;
  try {
    await getStripe().coupons.retrieve(id);
  } catch (err) {
    if ((err as { code?: string }).code !== "resource_missing") throw err;
    await getStripe().coupons.create({ id, percent_off: offBp / 100, duration: "forever", name: `Agreed terms: ${offBp / 100}% off` });
  }
  return id;
}

/** What a new or changed subscription of `accountId` is billed for a plan whose list price
 * is `listMinor`: its own terms in effect now, else the list price. */
async function priceForAccount(accountId: string, listMinor: number): Promise<{ unitAmount: number; discounts: { coupon: string }[] }> {
  const { adjustBp } = termsAt((await loadAccountTerms([accountId])).get(accountId) ?? []);
  if (adjustBp > 0) return { unitAmount: adjustedCents(listMinor, adjustBp), discounts: [] };
  if (adjustBp < 0) return { unitAmount: listMinor, discounts: [{ coupon: await termsCoupon(-adjustBp) }] };
  return { unitAmount: listMinor, discounts: [] };
}

/** A plan's list price for `accountId`: the catalogue's, or for Enterprise the price agreed
 * for the organization it holds. */
async function listPriceMinor(accountId: string, plan: PlanId, interval: BillingInterval): Promise<number | null> {
  if (plan !== "enterprise") return planPriceMinor(plan, interval);
  const row = await queryOne<{ price: number | null }>(
    `select max(o.enterprise_price_minor) as price from memberships m join organizations o on o.id = m.organization_id
     where m.account_id = $1 and m.org_role = 'owner'`,
    [accountId],
  );
  return row?.price ?? null;
}

/** Puts every running plan subscription of `accountId` on `adjustBp` (0: the list price)
 * from its next renewal: nothing is charged or credited now (`proration_behavior: none`).
 * Safe to repeat: it sets the whole state each time. The webhook's
 * customer.subscription.updated records the new price as usual. */
export async function applyTermsToSubscriptions(accountId: string, adjustBp: number): Promise<number> {
  const subs = await query<{ plan: PlanId; billing_interval: BillingInterval; stripe_subscription_id: string }>(
    `select plan, billing_interval, stripe_subscription_id from subscriptions
     where account_id = $1 and channel_id is null and status in ('active', 'past_due')`,
    [accountId],
  );
  for (const sub of subs) await repriceSubscription(accountId, sub, adjustBp);
  return subs.length;
}

type RunningSub = { plan: PlanId; billing_interval: BillingInterval; stripe_subscription_id: string };

/** Bills one subscription the plan's list price in effect now, with `adjustBp`, from its next
 * renewal (`proration_behavior: none`). Safe to repeat. */
async function repriceSubscription(accountId: string, sub: RunningSub, adjustBp: number): Promise<void> {
  const list = await listPriceMinor(accountId, sub.plan, sub.billing_interval);
  if (list == null) throw new Error(`No list price for the ${sub.plan} plan of account ${accountId}.`);
  const target = adjustBp > 0 ? adjustedCents(list, adjustBp) : list;
  const current = await getStripe().subscriptions.retrieve(sub.stripe_subscription_id);
  const item = current.items.data[0];
  if (!item) throw new Error(`Stripe subscription ${sub.stripe_subscription_id} has no line item.`);
  await getStripe().subscriptions.update(sub.stripe_subscription_id, {
    proration_behavior: "none",
    discounts: adjustBp < 0 ? [{ coupon: await termsCoupon(-adjustBp) }] : "",
    ...(item.price.unit_amount === target
      ? {}
      : {
          items: [{
            id: item.id,
            price_data: {
              currency: item.price.currency, product: await getOrCreatePlanProduct(sub.plan), unit_amount: target,
              recurring: { interval: sub.billing_interval },
            },
          }],
        }),
  });
}

/** NexBoard moved a plan's existing subscribers to its new price (move_at_renewal): bills
 * subscription `subscriptionId` (subscriptions.id) the list price in effect now, with the
 * account's own terms, from its next renewal. `gone` when it has ended or changed plan. */
export async function moveSubscriptionToListPrice(
  subscriptionId: string,
  plan: PlanId,
  interval: BillingInterval,
): Promise<"moved" | "gone"> {
  const sub = await queryOne<RunningSub & { account_id: string }>(
    `select account_id, plan, billing_interval, stripe_subscription_id from subscriptions
     where id = $1 and channel_id is null and status in ('active', 'past_due') and plan = $2 and billing_interval = $3`,
    [subscriptionId, plan, interval],
  );
  if (!sub) return "gone";
  const { adjustBp } = termsAt((await loadAccountTerms([sub.account_id])).get(sub.account_id) ?? []);
  await repriceSubscription(sub.account_id, sub, adjustBp);
  return "moved";
}

/** Any existing active/past_due row for this account on ANY plan — not just the one
 * being requested. Whether this is a brand-new subscription or a change to one already
 * running hinges on whether the account has a paid subscription at all, never on which
 * plan it happens to be. Found live 2026-09-25: the previous version of this check only
 * looked for an existing row on the SAME plan, so switching Premium -> Family sailed
 * straight through to a brand-new Checkout Session — a second, independent Stripe
 * subscription billing in parallel with the first, instead of replacing it. Shared with
 * startAppSubscription() below so the website and the MYHitch app decide "new vs change"
 * identically. */
async function findActivePaidSubscription(accountId: string) {
  return queryOne<{
    id: string;
    plan: PlanId;
    billing_interval: BillingInterval;
    stripe_subscription_id: string;
  }>(
    `select id, plan, billing_interval, stripe_subscription_id from subscriptions
     where account_id = $1 and status in ('active', 'past_due') limit 1`,
    [accountId],
  );
}

/** The one place "subscribe" and "change plan" both go through. `returnPath` is where
 * the page the request came from wants a Checkout redirect to land back on — unused for
 * the in-place-change branch, which never redirects at all (the existing subscription's
 * Stripe Customer already has a saved default payment method from its own original
 * Checkout, so a change is charged/credited against that directly). A plan can be
 * started or changed from more than one place (a video paywall, the plans page, account
 * settings). */
export async function startOrChangePlan(
  accountId: string,
  accountEmail: string,
  plan: PlanId,
  interval: BillingInterval,
  returnPath: string,
): Promise<StartOrChangePlanResult> {
  const definition = PLAN_CATALOG[plan];
  const unitAmount = await planPriceMinor(plan, interval);
  if (!unitAmount) return { outcome: "invalid_interval" };

  const existing = await findActivePaidSubscription(accountId);
  // The account's own terms from NexBoard, if any: a price for this business, or a coupon.
  const price = await priceForAccount(accountId, unitAmount);

  if (existing && existing.plan === plan && existing.billing_interval === interval) {
    return { outcome: "already_subscribed" };
  }

  if (existing) {
    // A real change to an already-running subscription: swap its one line item's price
    // in place (same subscription id, same items[0].id) rather than starting a second
    // Stripe subscription. `always_invoice` settles the prorated difference immediately
    // — charged now for an upgrade, credited now for a downgrade — instead of silently
    // carrying it to the next renewal invoice, so what happened on screen matches what
    // Stripe actually billed right away.
    const stripeSubscription = await getStripe().subscriptions.retrieve(existing.stripe_subscription_id);
    const itemId = stripeSubscription.items.data[0]?.id;
    if (!itemId) throw new Error(`Stripe subscription ${existing.stripe_subscription_id} has no line item.`);
    const productId = await getOrCreatePlanProduct(plan);

    const updated = await getStripe().subscriptions.update(existing.stripe_subscription_id, {
      items: [
        {
          id: itemId,
          price_data: {
            currency: definition.currency,
            product: productId,
            unit_amount: price.unitAmount,
            recurring: { interval },
          },
        },
      ],
      discounts: price.discounts.length ? price.discounts : "",
      proration_behavior: "always_invoice",
      metadata: { accountId, plan },
      // "cancel at period end" belongs to the subscription object, not to whichever
      // plan is currently attached to it — since a change re-prices that same
      // subscription rather than replacing it, a pending cancellation from before the
      // change would otherwise silently carry over. Found live 2026-09-25: a client
      // cancelled while on Premium, then changed their mind and switched to Family —
      // the switch went through, but the subscription was still scheduled to end,
      // because nothing had told Stripe otherwise. Choosing to change plans is an
      // unambiguous "I want to keep subscribing" signal, so it clears any pending
      // cancellation as part of the same update.
      cancel_at_period_end: false,
    });
    await upsertSubscriptionFromStripe(updated);
    const item = updated.items.data[0];
    return {
      outcome: "changed",
      plan,
      currentPeriodEnd: item?.current_period_end ? new Date(item.current_period_end * 1000).toISOString() : null,
    };
  }

  const session = await getStripe().checkout.sessions.create({
    mode: "subscription",
    customer_email: accountEmail,
    line_items: [
      {
        price_data: {
          currency: definition.currency,
          product_data: { name: definition.productName },
          unit_amount: price.unitAmount,
          recurring: { interval },
        },
        quantity: 1,
      },
    ],
    discounts: price.discounts.length ? price.discounts : undefined,
    // Also set on the subscription itself (not just this session) so a later
    // customer.subscription.updated/deleted webhook — which carries the Subscription
    // object, not the Checkout Session — still has accountId/plan to work with.
    subscription_data: { metadata: { accountId, plan } },
    success_url: `${SITE_URL}${returnPath}?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${SITE_URL}${returnPath}?checkout=cancelled`,
    metadata: { accountId, plan },
  });
  if (!session.url) throw new Error("Stripe did not return a Checkout URL.");
  return { outcome: "checkout_required", url: session.url };
}

export type StartAppSubscriptionResult =
  | { outcome: "invalid_interval" }
  | { outcome: "already_subscribed" }
  | { outcome: "changed"; plan: PlanId; currentPeriodEnd: string | null }
  | { outcome: "payment_required"; clientSecret: string; customerId: string; subscriptionId: string }
  | { outcome: "active"; customerId: string; subscriptionId: string };

function isCatalogPlan(value: string | undefined): value is PlanId {
  return Boolean(value) && Object.prototype.hasOwnProperty.call(PLAN_CATALOG, value as string);
}

/** The Stripe Customer the MYHitch app's PaymentSheet pays as — it has to be a real
 * Customer (unlike the website's Checkout, which only passes `customer_email` and lets
 * Stripe make one per session) so the sheet can list and save cards. No schema change:
 * a customer this flow created is tagged `metadata.accountId` and found again by email;
 * failing that, the customer behind this account's most recent website-bought plan is
 * reused (its saved card shows up in the sheet), checked against Stripe first since a
 * seeded demo row may carry a made-up id; otherwise a new one is created. */
async function ensurePlanCustomer(accountId: string, accountEmail: string): Promise<string> {
  const stripe = getStripe();
  if (accountEmail) {
    const byEmail = await stripe.customers.list({ email: accountEmail, limit: 100 });
    const tagged = byEmail.data.find((customer) => customer.metadata?.accountId === accountId);
    if (tagged) return tagged.id;
  }

  const previous = await queryOne<{ stripe_customer_id: string }>(
    `select stripe_customer_id from subscriptions
     where account_id = $1 and channel_id is null
     order by created_at desc limit 1`,
    [accountId],
  );
  if (previous) {
    try {
      const customer = await stripe.customers.retrieve(previous.stripe_customer_id);
      if (!("deleted" in customer && customer.deleted)) return customer.id;
    } catch (err) {
      if ((err as { code?: string }).code !== "resource_missing") throw err;
    }
  }

  const created = await stripe.customers.create({
    email: accountEmail || undefined,
    metadata: { accountId },
  });
  return created.id;
}

/** True when `customerId` is one of this account's own Stripe Customers — either one
 * already on a `subscriptions` row of theirs, or one ensurePlanCustomer() tagged. */
async function accountOwnsCustomer(accountId: string, customerId: string): Promise<boolean> {
  const known = await queryOne(
    `select 1 from subscriptions where account_id = $1 and stripe_customer_id = $2 limit 1`,
    [accountId, customerId],
  );
  if (known) return true;
  try {
    const customer = await getStripe().customers.retrieve(customerId);
    if ("deleted" in customer && customer.deleted) return false;
    return customer.metadata?.accountId === accountId;
  } catch (err) {
    if ((err as { code?: string }).code === "resource_missing") return false;
    throw err;
  }
}

/** The MYHitch app's counterpart of startOrChangePlan(): same "new vs change" decision
 * and same in-place change (delegated to startOrChangePlan(), which never reaches its
 * Checkout branch while a paid row exists), but a brand-new plan is paid for in the app
 * with Stripe's native PaymentSheet instead of a Checkout redirect. The subscription is
 * created `default_incomplete` and its first invoice's client secret handed back; it
 * carries the same `{ accountId, plan }` metadata as a Checkout-made one, so the
 * webhook's customer.subscription.updated / invoice.paid handling records it exactly the
 * same way once it's paid (upsertSubscriptionFromStripe() deliberately skips it while
 * it's still unpaid — see there). */
export async function startAppSubscription(
  accountId: string,
  accountEmail: string,
  plan: PlanId,
  interval: BillingInterval,
): Promise<StartAppSubscriptionResult> {
  const definition = PLAN_CATALOG[plan];
  const unitAmount = await planPriceMinor(plan, interval);
  if (!unitAmount) return { outcome: "invalid_interval" };

  if (await findActivePaidSubscription(accountId)) {
    const result = await startOrChangePlan(accountId, accountEmail, plan, interval, "/");
    // Only reachable if the paid row vanished between the two reads (a concurrent
    // cancellation) — never answer the app with a web Checkout URL it can't use.
    if (result.outcome === "checkout_required") throw new Error("Paid subscription disappeared mid-change.");
    return result;
  }

  const stripe = getStripe();
  const customerId = await ensurePlanCustomer(accountId, accountEmail);

  // An earlier attempt the user backed out of leaves an `incomplete` subscription
  // behind (Stripe expires it after ~23h). Cancel this account's plan ones first so a
  // repeat tap — possibly for a different plan — never leaves two that could both be
  // paid. Channel memberships/patron tips on the same customer are left alone.
  const abandoned = await stripe.subscriptions.list({ customer: customerId, status: "incomplete", limit: 100 });
  for (const stale of abandoned.data) {
    if (stale.metadata?.accountId === accountId && !stale.metadata?.channelId && isCatalogPlan(stale.metadata?.plan)) {
      await stripe.subscriptions.cancel(stale.id);
    }
  }

  const productId = await getOrCreatePlanProduct(plan);
  const price = await priceForAccount(accountId, unitAmount);
  const subscription = await stripe.subscriptions.create({
    customer: customerId,
    items: [
      {
        price_data: {
          currency: definition.currency,
          product: productId,
          unit_amount: price.unitAmount,
          recurring: { interval },
        },
      },
    ],
    discounts: price.discounts.length ? price.discounts : undefined,
    payment_behavior: "default_incomplete",
    payment_settings: { save_default_payment_method: "on_subscription" },
    metadata: { accountId, plan },
    expand: ["latest_invoice.confirmation_secret"],
  });

  const clientSecret = invoiceClientSecret(subscription.latest_invoice);
  if (clientSecret) {
    return { outcome: "payment_required", clientSecret, customerId, subscriptionId: subscription.id };
  }
  // Nothing to pay (e.g. a customer credit balance covered the first invoice), so it's
  // already live — record it now rather than waiting on the webhook.
  if (subscription.status === "active" || subscription.status === "trialing") {
    await upsertSubscriptionFromStripe(subscription);
    return { outcome: "active", customerId, subscriptionId: subscription.id };
  }
  throw new Error(`Stripe subscription ${subscription.id} has no payment to confirm.`);
}

export type ConfirmAppSubscriptionResult = { outcome: "confirmed" } | { outcome: "not_found" };

/** Called by the MYHitch app once its PaymentSheet finishes, so the plan shows up right
 * away instead of waiting on the webhook — the app's equivalent of
 * verifySubscriptionSession() for a Checkout return. A client-supplied id is never
 * trusted: it must be this account's subscription on one of this account's customers. */
export async function confirmAppSubscription(
  accountId: string,
  subscriptionId: string,
): Promise<ConfirmAppSubscriptionResult> {
  let subscription: Stripe.Subscription;
  try {
    subscription = await getStripe().subscriptions.retrieve(subscriptionId);
  } catch (err) {
    const { statusCode, code } = err as { statusCode?: number; code?: string };
    if (statusCode === 404 || code === "resource_missing") return { outcome: "not_found" };
    throw err;
  }
  const customerId = typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id;
  if (subscription.metadata?.accountId !== accountId || !(await accountOwnsCustomer(accountId, customerId))) {
    return { outcome: "not_found" };
  }
  await upsertSubscriptionFromStripe(subscription);
  return { outcome: "confirmed" };
}

export type StartEnterpriseSubscriptionResult =
  | { outcome: "checkout_required"; url: string }
  | { outcome: "already_subscribed" }
  | { outcome: "not_awaiting_payment" };

/** Enterprise's real checkout — deliberately not routed through startOrChangePlan()
 * above, which assumes a fixed PLAN_CATALOG price. Enterprise's price is whatever a
 * super-admin negotiated and set on this specific organization (see
 * adminEnterprise.ts's approveEnterpriseApplication()) — same real Stripe Checkout
 * Session shape as a brand-new premium/family/business subscribe, just with the amount
 * read from the organization instead of a catalog. There's no "change" branch: an
 * Enterprise account only ever has one negotiated price to pay for, not several tiers to
 * switch between. `orgId` is threaded into the subscription's own metadata (unlike the
 * other plans) so the webhook can flip organizations.enterprise_status to 'active' once
 * the first invoice is actually paid. */
export async function startEnterpriseSubscription(
  accountId: string,
  accountEmail: string,
  orgId: string,
  returnPath: string,
): Promise<StartEnterpriseSubscriptionResult> {
  const org = await queryOne<{
    name: string;
    enterprise_status: "pending" | "awaiting_payment" | "active" | "rejected" | null;
    enterprise_price_minor: number | null;
    enterprise_billing_interval: BillingInterval | null;
  }>(
    `select name, enterprise_status, enterprise_price_minor, enterprise_billing_interval
     from organizations where id = $1`,
    [orgId],
  );
  if (
    !org ||
    org.enterprise_status !== "awaiting_payment" ||
    !org.enterprise_price_minor ||
    !org.enterprise_billing_interval
  ) {
    return { outcome: "not_awaiting_payment" };
  }

  const existing = await queryOne<{ id: string }>(
    `select id from subscriptions where account_id = $1 and plan = 'enterprise' and status in ('active', 'past_due') limit 1`,
    [accountId],
  );
  if (existing) return { outcome: "already_subscribed" };
  const price = await priceForAccount(accountId, org.enterprise_price_minor);

  const session = await getStripe().checkout.sessions.create({
    mode: "subscription",
    customer_email: accountEmail,
    line_items: [
      {
        price_data: {
          currency: "aud",
          product_data: { name: `Nexus Enterprise — ${org.name}` },
          unit_amount: price.unitAmount,
          recurring: { interval: org.enterprise_billing_interval },
        },
        quantity: 1,
      },
    ],
    discounts: price.discounts.length ? price.discounts : undefined,
    subscription_data: { metadata: { accountId, plan: "enterprise", orgId } },
    success_url: `${SITE_URL}${returnPath}?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${SITE_URL}${returnPath}?checkout=cancelled`,
    metadata: { accountId, plan: "enterprise", orgId },
  });
  if (!session.url) throw new Error("Stripe did not return a Checkout URL.");
  return { outcome: "checkout_required", url: session.url };
}

function mapStripeStatus(status: Stripe.Subscription.Status): "active" | "past_due" | "cancelled" | "incomplete" {
  if (status === "active" || status === "trialing") return "active";
  if (status === "past_due" || status === "unpaid") return "past_due";
  if (status === "canceled") return "cancelled";
  return "incomplete";
}

/** Credits real platform-wide plan revenue once per Stripe invoice — the exact mirror of
 * channelMemberships.ts's recordMembershipPaymentFromInvoice(), which only records when
 * the invoice's underlying subscription HAS a channelId (a channel membership); this
 * records when it does NOT (a platform-wide Premium/Family/Business plan). The two
 * functions are always called together from the webhook's invoice.paid handler and are
 * exact complements, so the same invoice is never recorded into both tables. Found live
 * 2026-09-24 while scoping the real admin finance page: this had no counterpart at all
 * before now — real Stripe subscription revenue, the platform's actual primary revenue
 * stream under the six-tier pricing model, was being collected with zero local record of
 * it (getPlatformRevenueSummary() only ever summed entitlements/membership_payments). */
export async function recordSubscriptionPaymentFromInvoice(invoice: Stripe.Invoice): Promise<void> {
  const subscriptionRef = invoice.parent?.subscription_details?.subscription;
  const stripeSubscriptionId = typeof subscriptionRef === "string" ? subscriptionRef : subscriptionRef?.id;
  if (!stripeSubscriptionId) return;

  const subscription = await getStripe().subscriptions.retrieve(stripeSubscriptionId);
  const { accountId, channelId, plan } = subscription.metadata ?? {};
  if (!accountId || channelId) return; // channel membership, or metadata missing — not platform revenue

  await query(
    `insert into subscription_payments (account_id, plan, amount_minor, currency, stripe_invoice_id)
     values ($1, $2, $3, $4, $5)
     on conflict (stripe_invoice_id) do nothing`,
    [accountId, (plan as PlanId | undefined) ?? "premium", invoice.amount_paid, (invoice.currency ?? "aud").toUpperCase(), invoice.id],
  );
}

/** Idempotent upsert keyed on stripe_subscription_id — the webhook's
 * customer.subscription.* handlers and the checkout-return page's verify call can both
 * reach this for the same subscription without creating duplicates, same pattern as
 * commerce.ts's fulfillCheckoutSession(). The `on conflict` clause must set every column
 * this function ever derives from the live Stripe object, `plan`/`billing_interval`
 * included — found live 2026-09-25: it previously omitted both, so startOrChangePlan()'s
 * real update-in-place (which changes exactly those two columns' Stripe-side meaning)
 * updated `price_minor` correctly but left `plan` stuck on the account's old plan. The
 * UI kept reading that stale `plan`, so it looked like the change silently failed and
 * kept offering the same "upgrade" action — which re-ran the real Stripe update against
 * a subscription already on the new price, correctly producing a $0 proration each time
 * (never a double charge, just a confusing stream of $0 invoices). */
export async function upsertSubscriptionFromStripe(subscription: Stripe.Subscription): Promise<void> {
  const accountId = subscription.metadata?.accountId;
  const plan = (subscription.metadata?.plan as PlanId | undefined) ?? "premium";
  if (!accountId) {
    console.error("Stripe subscription missing accountId metadata", subscription.id);
    return;
  }
  // A subscription that was never paid for — the MYHitch app's PaymentSheet flow
  // (startAppSubscription()) creates one `incomplete` before payment, and it ends up
  // `incomplete_expired` or cancelled if the user backs out — never granted anything,
  // so it gets no row (and no "subscription updated" notification). Stripe never moves
  // a subscription back to `incomplete` once paid, so skipping that status also keeps a
  // late, out-of-order customer.subscription.created snapshot from regressing a row
  // that's already active. A cancellation only updates a row that already exists.
  if (subscription.status === "incomplete" || subscription.status === "incomplete_expired") return;
  if (subscription.status === "canceled") {
    const known = await queryOne(`select 1 from subscriptions where stripe_subscription_id = $1`, [subscription.id]);
    if (!known) return;
  }
  const item = subscription.items.data[0];
  const priceMinor = item?.price.unit_amount ?? PLAN_CATALOG[plan].prices.month ?? 0;
  const currency = (item?.price.currency ?? PLAN_CATALOG[plan].currency).toUpperCase();
  const billingInterval: BillingInterval = item?.price.recurring?.interval === "year" ? "year" : "month";
  const periodEnd = item?.current_period_end ? new Date(item.current_period_end * 1000) : null;
  const customerId = typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id;

  const status = mapStripeStatus(subscription.status);

  await query(
    `insert into subscriptions (
       account_id, plan, billing_interval, stripe_customer_id, stripe_subscription_id,
       status, price_minor, currency, current_period_end, cancel_at_period_end
     ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     on conflict (stripe_subscription_id) do update set
       plan = $2, billing_interval = $3, status = $6, price_minor = $7, currency = $8,
       current_period_end = $9, cancel_at_period_end = $10`,
    [
      accountId,
      plan,
      billingInterval,
      customerId,
      subscription.id,
      status,
      priceMinor,
      currency,
      periodEnd,
      subscription.cancel_at_period_end,
      ],
    );

    await emitNotification(
      accountId,
      'subscription-updated',
      'Subscription Updated',
      `Your subscription to the ${plan} plan has been successfully updated.`,
      '/business/billing'
    );

    // Enterprise-only: organizations.enterprise_status is the pre-payment workflow state
  // (pending/awaiting_payment/rejected) an admin drives — real access is always gated on
  // this real Stripe status (checkRealPlanActive(), same as Business), never on the
  // stored flag alone. Setting it to 'active'/'awaiting_payment' here purely keeps the
  // admin's own application list honest about who's actually paying versus who lapsed,
  // without it ever being the thing that grants or revokes access.
  const orgId = subscription.metadata?.orgId;
  if (plan === "enterprise" && orgId) {
    await query(
      `update organizations set enterprise_status = $2 where id = $1 and enterprise_status is distinct from 'rejected'`,
      [orgId, status === "active" ? "active" : "awaiting_payment"],
    );
  }
}

/** Premium and Family both carry the full content-access benefit in the pricing model
 * ("All Premium benefits" is Family's first line) — Business does not (it's about
 * promotion/campaign tools, not content consumption), so it's deliberately excluded
 * here despite also being a paid plan. */
export async function checkRealContentAccess(accountId: string): Promise<boolean> {
  // limit 1 — queryOne() throws if a query returns more than one row, and nothing in the
  // schema stops an account from ending up with two simultaneously 'active' rows (e.g. a
  // Stripe webhook race during an upgrade); this only ever cared about existence. Found
  // live: a real account with two active rows 500'd every download/content-access check.
  const row = await queryOne(
    `select 1 from subscriptions where account_id = $1 and plan in ('premium', 'family') and status = 'active' limit 1`,
    [accountId],
  );
  return Boolean(row);
}

export async function checkRealPlanActive(accountId: string, plan: PlanId): Promise<boolean> {
  const row = await queryOne(
    `select 1 from subscriptions where account_id = $1 and plan = $2 and status = 'active' limit 1`,
    [accountId, plan],
  );
  return Boolean(row);
}

export interface RealSubscriptionRow {
  id: string;
  plan: PlanId;
  billingInterval: BillingInterval;
  status: "active" | "past_due" | "cancelled" | "incomplete";
  priceMinor: number;
  currency: string;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  createdAt: string;
}

export async function listRealSubscriptions(accountId: string): Promise<RealSubscriptionRow[]> {
  const rows = await query<{
    id: string;
    plan: PlanId;
    billing_interval: BillingInterval;
    status: RealSubscriptionRow["status"];
    price_minor: number;
    currency: string;
    current_period_end: string | null;
    cancel_at_period_end: boolean;
    created_at: string;
  }>(
    `select id, plan, billing_interval, status, price_minor, currency, current_period_end,
            cancel_at_period_end, created_at
     from subscriptions
     where account_id = $1
     order by created_at desc`,
    [accountId],
  );
  return rows.map((row) => ({
    id: row.id,
    plan: row.plan,
    billingInterval: row.billing_interval,
    status: row.status,
    priceMinor: row.price_minor,
    currency: row.currency,
    currentPeriodEnd: row.current_period_end,
    cancelAtPeriodEnd: row.cancel_at_period_end,
    createdAt: row.created_at,
  }));
}

export interface PlanPurchaseRow {
  id: string;
  plan: PlanId;
  planLabel: string;
  amountMinor: number;
  currency: string;
  invoiceNumber: string;
  purchasedAt: string;
  receiptUrl: string | null;
}

/** Real receipts for real plan billing — one row per paid Stripe invoice, not per
 * `subscriptions` row, since a subscription renews monthly/yearly and each renewal is
 * its own payment. Plan/interval come from our own `subscriptions` table (keyed by the
 * invoice's underlying Stripe subscription id) rather than Stripe's line-item pricing
 * shape, which doesn't expose the recurring interval directly. No new schema needed for
 * the receipt itself — Stripe's own hosted invoice already has a real, downloadable
 * receipt (`hosted_invoice_url`). */
export async function listRealPlanPurchases(accountId: string): Promise<PlanPurchaseRow[]> {
  const subs = await query<{
    stripe_customer_id: string;
    stripe_subscription_id: string;
    plan: PlanId;
    billing_interval: BillingInterval;
  }>(
    `select stripe_customer_id, stripe_subscription_id, plan, billing_interval
     from subscriptions where account_id = $1`,
    [accountId],
  );
  if (subs.length === 0) return [];

  const bySubscriptionId = new Map(subs.map((row) => [row.stripe_subscription_id, row]));
  const customerIds = [...new Set(subs.map((row) => row.stripe_customer_id))];

  const rows: PlanPurchaseRow[] = [];
  for (const customerId of customerIds) {
    // Best-effort per customer — one bad/non-Stripe customer id (e.g. a manually seeded
    // demo row) shouldn't 500 the whole purchases page over its "Receipt" column.
    let invoices: Stripe.ApiList<Stripe.Invoice>;
    try {
      invoices = await getStripe().invoices.list({ customer: customerId, limit: 100 });
    } catch (err) {
      if (err instanceof StripeNotConfiguredError) return [];
      console.error("Failed to list Stripe invoices for customer", customerId, err);
      continue;
    }
    for (const invoice of invoices.data) {
      if (invoice.status !== "paid") continue;
      // A $0 invoice isn't a purchase — under this pricing model (no trials, no
      // coupons) the only way one exists is a redundant plan-change update that landed
      // on a price already in effect (see upsertSubscriptionFromStripe()'s header for
      // the bug that used to make that easy to trigger by accident). Real money moved
      // zero times; nothing here is worth a receipt.
      if (invoice.amount_paid === 0) continue;
      const subscriptionRef = invoice.parent?.subscription_details?.subscription;
      const subscriptionId =
        typeof subscriptionRef === "string" ? subscriptionRef : subscriptionRef?.id;
      const match = subscriptionId ? bySubscriptionId.get(subscriptionId) : undefined;
      const plan = match?.plan ?? "premium";
      const interval = match?.billing_interval ?? "month";
      rows.push({
        id: invoice.id,
        plan,
        planLabel: `${PLAN_CATALOG[plan].productName} — ${interval === "year" ? "Yearly" : "Monthly"}`,
        amountMinor: invoice.amount_paid,
        currency: invoice.currency.toUpperCase(),
        invoiceNumber: invoice.number ?? invoice.id,
        purchasedAt: new Date(invoice.created * 1000).toISOString(),
        receiptUrl: invoice.hosted_invoice_url ?? invoice.invoice_pdf ?? null,
      });
    }
  }
  return rows.sort((a, b) => b.purchasedAt.localeCompare(a.purchasedAt));
}

// Same shape as commerce.ts's VerifyCheckoutSessionResult ({ granted } | { outcome:
// "not_your_session" }) so the checkout-return page can handle either mode identically.
export type VerifySubscriptionSessionResult = { granted: boolean } | { outcome: "not_your_session" };

/** Same role as commerce.ts's verifyCheckoutSession() — called by the checkout-return
 * page as a UX nicety on top of the webhook (see that function's header comment for why
 * both reaching the same fulfillment is safe). */
export async function verifySubscriptionSession(
  sessionId: string,
  requestingAccountId: string,
): Promise<VerifySubscriptionSessionResult> {
  const session = await getStripe().checkout.sessions.retrieve(sessionId, { expand: ["subscription"] });
  const accountId = session.metadata?.accountId;
  if (accountId !== requestingAccountId) return { outcome: "not_your_session" };

  if (session.subscription && typeof session.subscription !== "string") {
    await upsertSubscriptionFromStripe(session.subscription);
  }
  const plan = (session.metadata?.plan as PlanId | undefined) ?? "premium";
  const granted = await checkRealPlanActive(requestingAccountId, plan);
  return { granted };
}

export type CancelSubscriptionResult =
  | { outcome: "success"; currentPeriodEnd: string | null }
  | { outcome: "not_found" };

/** Cancels at period end, not immediately — matching what the account/subscriptions
 * page has always told the user ("access continues until {renewsAt}"), a promise the
 * mock's own cancelSubscription() never actually kept (it flipped status immediately).
 * Real Stripe's cancel_at_period_end makes that copy accurate for the first time. */
export async function cancelRealSubscription(
  accountId: string,
  subscriptionRowId: string,
): Promise<CancelSubscriptionResult> {
  const row = await queryOne<{ stripe_subscription_id: string }>(
    `select stripe_subscription_id from subscriptions where id = $1 and account_id = $2`,
    [subscriptionRowId, accountId],
  );
  if (!row) return { outcome: "not_found" };

  const updated = await getStripe().subscriptions.update(row.stripe_subscription_id, {
    cancel_at_period_end: true,
  });
  await upsertSubscriptionFromStripe(updated);
  const item = updated.items.data[0];
  return {
    outcome: "success",
    currentPeriodEnd: item?.current_period_end ? new Date(item.current_period_end * 1000).toISOString() : null,
  };
}

/** The missing counterpart to cancelRealSubscription() — found live 2026-09-25: there
 * was no way to undo a pending cancellation at all short of waiting for it to actually
 * lapse and buying a new subscription, and startOrChangePlan()'s own auto-clear of
 * cancel_at_period_end only fires when the account actively changes plan, not when they
 * just want to stay on the one they already have. */
export async function resumeRealSubscription(
  accountId: string,
  subscriptionRowId: string,
): Promise<CancelSubscriptionResult> {
  const row = await queryOne<{ stripe_subscription_id: string }>(
    `select stripe_subscription_id from subscriptions where id = $1 and account_id = $2`,
    [subscriptionRowId, accountId],
  );
  if (!row) return { outcome: "not_found" };

  const updated = await getStripe().subscriptions.update(row.stripe_subscription_id, {
    cancel_at_period_end: false,
  });
  await upsertSubscriptionFromStripe(updated);
  const item = updated.items.data[0];
  return {
    outcome: "success",
    currentPeriodEnd: item?.current_period_end ? new Date(item.current_period_end * 1000).toISOString() : null,
  };
}
