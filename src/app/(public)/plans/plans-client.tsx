"use client";

import {
  IconBriefcase,
  IconBuilding,
  IconCheck,
  IconDeviceTv,
  IconUsers,
  IconVideo,
} from "@tabler/icons-react";
import Link from "next/link";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/field";
import { ConfirmModal, Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { Badge } from "@/components/ui/badge";
import {
  useCurrentUser,
  useStartSubscription,
  useSubscriptions,
  useUpdateUser,
} from "@/lib/mock-api/hooks";
import { formatAud, PLAN_TEXT, yearlySavingPercent, type PlanPrices } from "@/lib/planCatalog";
import { usePlanPrices } from "@/lib/planPricesClient";

type PlanId = "premium" | "family" | "business";
type Interval = "month" | "year";

interface PlanDef {
  id: string;
  icon: React.ReactNode;
  name: string;
  tagline: string;
  price: { month: number } | { month: number; year: number } | "free" | "custom";
  priceNote?: string;
  benefits: string[];
  cta: string;
  tone: "neutral" | "accent" | "purple" | "green" | "orange" | "dark";
}

// Names, taglines and benefits come from @/lib/planCatalog; prices are the ones in effect
// (NexBoard sets them, server/planPrices.ts), the same ones checkout charges. Only the look of
// each card is set here.
const plansFor = (prices: PlanPrices): PlanDef[] => [
  {
    id: "free",
    icon: <IconVideo />,
    name: PLAN_TEXT.free.name,
    tagline: PLAN_TEXT.free.tagline,
    price: "free",
    benefits: PLAN_TEXT.free.benefits,
    cta: "Get Started",
    tone: "neutral",
  },
  {
    id: "premium",
    icon: <IconDeviceTv />,
    name: PLAN_TEXT.premium.name,
    tagline: PLAN_TEXT.premium.tagline,
    price: { month: prices.premium.month!, year: prices.premium.year! },
    priceNote: `save ${yearlySavingPercent(prices.premium)}% yearly`,
    benefits: PLAN_TEXT.premium.benefits,
    cta: "Start Premium",
    tone: "accent",
  },
  {
    id: "family",
    icon: <IconUsers />,
    name: PLAN_TEXT.family.name,
    tagline: PLAN_TEXT.family.tagline,
    price: { month: prices.family.month! },
    priceNote: "up to 5 profiles",
    benefits: PLAN_TEXT.family.benefits,
    cta: "Start Family",
    tone: "purple",
  },
  {
    id: "creator",
    icon: <IconVideo />,
    name: PLAN_TEXT.creator.name,
    tagline: PLAN_TEXT.creator.tagline,
    price: "free",
    priceNote: "to start",
    benefits: PLAN_TEXT.creator.benefits,
    cta: "Start Creating",
    tone: "green",
  },
  {
    id: "business",
    icon: <IconBriefcase />,
    name: PLAN_TEXT.business.name,
    tagline: PLAN_TEXT.business.tagline,
    price: { month: prices.business.month!, year: prices.business.year! },
    priceNote: `save ${yearlySavingPercent(prices.business)}% yearly`,
    benefits: PLAN_TEXT.business.benefits,
    cta: "Grow Your Business",
    tone: "orange",
  },
  {
    id: "enterprise",
    icon: <IconBuilding />,
    name: PLAN_TEXT.enterprise.name,
    tagline: PLAN_TEXT.enterprise.tagline,
    price: "custom",
    priceNote: "for organisations, government & large businesses",
    benefits: PLAN_TEXT.enterprise.benefits,
    cta: "Contact Sales",
    tone: "dark",
  },
];

const TONE_CLASSES: Record<PlanDef["tone"], string> = {
  neutral: "border-border",
  accent: "border-accent ring-1 ring-accent/30",
  purple: "border-accent/45",
  green: "border-accent/45",
  orange: "border-accent/45",
  dark: "border-fg/30",
};

// The yearly toggle covers Premium and Business; say "up to" if their savings differ.
function yearlySaveLabel(prices: PlanPrices) {
  const savings = [yearlySavingPercent(prices.premium), yearlySavingPercent(prices.business)];
  return `save ${Math.min(...savings) === Math.max(...savings) ? "" : "up to "}${Math.max(...savings)}%`;
}

/** `prices`: the prices in effect when the page was made (plans/page.tsx). */
export function PlansClient({ prices: serverPrices }: { prices: PlanPrices }) {
  const prices = usePlanPrices(serverPrices);
  const PLANS = React.useMemo(() => plansFor(prices), [prices]);
  const YEARLY_SAVE_LABEL = yearlySaveLabel(prices);
  const { data: currentUser } = useCurrentUser();
  const { data: subscriptions = [] } = useSubscriptions();
  const startSubscription = useStartSubscription();
  const updateUser = useUpdateUser();
  const { toast } = useToast();
  const [interval, setIntervalValue] = React.useState<Interval>("month");
  const [salesOpen, setSalesOpen] = React.useState(false);
  const [pendingChange, setPendingChange] = React.useState<{ plan: PlanId; interval: Interval } | null>(null);
  const [selectedTrack, setSelectedTrack] = React.useState<"end-user" | "business">("end-user");

  const isCreator = Boolean(currentUser?.roles.includes("creator") || currentUser?.activeRole === "creator");
  const isBusiness = Boolean(currentUser?.roles.includes("business") || currentUser?.activeRole === "business");
  const isEnterprise = Boolean(
    currentUser?.roles.includes("enterprise") ||
      currentUser?.roles.includes("producer") ||
      currentUser?.activeRole === "enterprise",
  );

  const defaultTrack = isBusiness || isEnterprise || isCreator ? "business" : "end-user";
  React.useEffect(() => {
    if (currentUser) {
      setSelectedTrack(defaultTrack);
    }
  }, [currentUser, defaultTrack]);

  const filteredPlans = PLANS.filter(p => {
    if (selectedTrack === "end-user") return ["free", "premium", "family"].includes(p.id);
    return ["creator", "business", "enterprise"].includes(p.id);
  });

  const hasActiveSub = (planId: string) =>
    subscriptions.some(
      (s) =>
        s.status === "active" &&
        (s.plan ? s.plan === planId : s.id.includes(planId) || s.name.toLowerCase().includes(planId)),
    );

  const hasPaidViewerSub = hasActiveSub("family") || hasActiveSub("premium");

  // The one thing that decides whether clicking a plan button is a brand-new signup
  // (redirects to Stripe Checkout, which is its own confirmation step) or a real,
  // immediate charge/credit against a subscription already running (startOrChangePlan's
  // update-in-place — see subscriptions.ts) is whether the account already has ANY
  // active paid platform plan. Prefers the real `plan` field (Subscription's own header
  // comment on why: id/name string-matching silently drifts from reality) and falls back
  // to hasActiveSub's fuzzy match only for a mock row, which never has `plan` set.
  const activePaidSub = subscriptions.find(
    (s) =>
      s.status === "active" &&
      (s.plan
        ? s.plan === "premium" || s.plan === "family" || s.plan === "business"
        : hasActiveSub("premium") || hasActiveSub("family") || hasActiveSub("business")),
  );

  const planName = (id: PlanId) => PLANS.find((p) => p.id === id)?.name ?? id;
  const planPrice = (id: PlanId, planInterval: Interval): number => {
    const def = PLANS.find((p) => p.id === id)?.price;
    if (!def || def === "free" || def === "custom") return 0;
    return "year" in def && planInterval === "year" ? def.year : def.month;
  };

  /** Real money moves the instant a plan-change API call succeeds — no Stripe Checkout
   * page in between to act as a natural confirmation step, unlike a brand-new signup.
   * Found live 2026-09-25: a real account switched plans with one click and only found
   * out afterward that it had been charged. A fresh signup (no existing paid plan, or
   * re-picking the exact same plan) still goes straight through — Stripe's own Checkout
   * page is that case's confirmation. */
  const requestSubscribe = (plan: PlanId, planInterval: Interval) => {
    if (!currentUser) {
      handleSubscribe(plan, planInterval);
      return;
    }
    const activePlanId = activePaidSub?.plan;
    const isRealChange =
      activePaidSub &&
      (activePlanId !== plan || (activePaidSub.interval === "annual" ? "year" : "month") !== planInterval);
    if (isRealChange) {
      setPendingChange({ plan, interval: planInterval });
      return;
    }
    handleSubscribe(plan, planInterval);
  };

  const handleBecomeCreator = () => {
    if (!currentUser) return;
    updateUser.mutate(
      {
        roles: Array.from(new Set([...(currentUser.roles || []), "creator"])),
        activeRole: "creator",
      },
      {
        onSuccess: () => {
          toast({
            title: "Welcome to Nexus Creator!",
            description: "You now have access to Creator Studio.",
          });
        },
        onError: (err) => {
          toast({
            title: "Couldn't update role",
            description: err instanceof Error ? err.message : undefined,
            tone: "error",
          });
        },
      },
    );
  };

  const handleSubscribe = async (plan: PlanId, planInterval: Interval) => {
    if (!currentUser) {
      toast({
        title: "Create an account first",
        description: "Register (or sign in), then come back here to subscribe.",
      });
      return;
    }
    try {
      await startSubscription.mutateAsync({ plan, interval: planInterval });
    } catch (err) {
      toast({
        title: "Couldn't start checkout",
        description: err instanceof Error ? err.message : "Something went wrong. Try again.",
        tone: "error",
      });
      return;
    }
    toast({ title: `${plan[0].toUpperCase()}${plan.slice(1)} activated` });
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-10">
      <div className="mx-auto max-w-4xl text-center">
        <h1 className="nx-wide font-display text-4xl font-bold leading-[1.02] text-fg sm:text-6xl">
          One Platform. Endless Possibilities.
        </h1>
        <p className="mt-4 text-lg text-fg-muted">Choose the plan that&apos;s right for you.</p>
      </div>

      <div className="mt-6 flex flex-col items-center gap-4">
        {!currentUser && (
          <div className="inline-flex rounded-full border border-border bg-surface-2 p-1">
            <button
              type="button"
              onClick={() => setSelectedTrack("end-user")}
              className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                selectedTrack === "end-user" ? "bg-accent text-accent-fg" : "text-fg-muted"
              }`}
            >
              Personal
            </button>
            <button
              type="button"
              onClick={() => setSelectedTrack("business")}
              className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                selectedTrack === "business" ? "bg-accent text-accent-fg" : "text-fg-muted"
              }`}
            >
              Business
            </button>
          </div>
        )}
        <div className="inline-flex rounded-full border border-border bg-surface-2 p-1">
          <button
            type="button"
            onClick={() => setIntervalValue("month")}
            className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
              interval === "month" ? "bg-accent text-accent-fg" : "text-fg-muted"
            }`}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setIntervalValue("year")}
            className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
              interval === "year" ? "bg-accent text-accent-fg" : "text-fg-muted"
            }`}
          >
            Yearly <span className="text-xs opacity-80">({YEARLY_SAVE_LABEL})</span>
          </button>
        </div>
      </div>

      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {filteredPlans.map((plan) => {
          const isPaidPlan = plan.id === "premium" || plan.id === "family" || plan.id === "business";
          const yearlyAvailable = typeof plan.price === "object" && "year" in plan.price;
          const effectiveInterval: Interval = isPaidPlan && !yearlyAvailable ? "month" : interval;
          const priceDisplay =
            plan.price === "free"
              ? "$0"
              : plan.price === "custom"
                ? "Custom"
                : effectiveInterval === "year" && "year" in plan.price
                  ? formatAud(plan.price.year)
                  : formatAud(plan.price.month);
          const priceSuffix =
            plan.price === "free" || plan.price === "custom"
              ? ""
              : effectiveInterval === "year"
                ? " / year"
                : " / month";

          let ctaContent = null;
          let activeBadge: string | null = null;

          if (plan.id === "free") {
            if (!currentUser) {
              ctaContent = (
                <Button variant="secondary" block href="/auth/register">
                  {plan.cta}
                </Button>
              );
            } else {
              const isBasePlan = !hasPaidViewerSub && !isCreator && !isBusiness && !isEnterprise;
              activeBadge = isBasePlan ? "Current Plan" : "Included";
              ctaContent = (
                <Button variant="outline" block disabled className="opacity-70">
                  {isBasePlan ? "Current Base Plan" : "Included Free"}
                </Button>
              );
            }
          } else if (plan.id === "creator") {
            if (!currentUser) {
              ctaContent = (
                <Button variant="secondary" block href="/auth/register?role=creator">
                  {plan.cta}
                </Button>
              );
            } else if (isCreator) {
              activeBadge = "Active Creator";
              ctaContent = (
                <Button variant="secondary" block href="/studio">
                  Go to Creator Studio
                </Button>
              );
            } else {
              ctaContent = (
                <Button
                  variant="primary"
                  block
                  loading={updateUser.isPending}
                  onClick={handleBecomeCreator}
                >
                  Become a Creator (Free)
                </Button>
              );
            }
          } else if (plan.id === "premium") {
            const isSubbed = hasActiveSub("premium");
            const hasFamily = hasActiveSub("family");
            if (isSubbed) activeBadge = "Active Plan";
            else if (hasFamily) activeBadge = "Included";
            
            ctaContent = isSubbed ? (
              <Button variant="outline" block disabled className="opacity-70">
                Current Plan
              </Button>
            ) : hasFamily ? (
              <Button variant="outline" block disabled className="opacity-70">
                Included with Family
              </Button>
            ) : (
              <Button
                variant="primary"
                block
                loading={startSubscription.isPending}
                onClick={() => requestSubscribe("premium", effectiveInterval)}
              >
                {currentUser ? "Upgrade to Premium" : plan.cta}
              </Button>
            );
          } else if (plan.id === "family") {
            const isSubbed = hasActiveSub("family");
            if (isSubbed) activeBadge = "Active Plan";
            ctaContent = isSubbed ? (
              <Button variant="outline" block disabled className="opacity-70">
                Current Plan
              </Button>
            ) : (
              <Button
                variant="primary"
                block
                loading={startSubscription.isPending}
                onClick={() => requestSubscribe("family", effectiveInterval)}
              >
                {currentUser ? "Upgrade to Family" : plan.cta}
              </Button>
            );
          } else if (plan.id === "business") {
            if (isBusiness || hasActiveSub("business")) {
              activeBadge = "Active Role";
              ctaContent = (
                <Button variant="secondary" block href="/business">
                  Go to Business Portal
                </Button>
              );
            } else {
              ctaContent = (
                <Button
                  variant="primary"
                  block
                  loading={startSubscription.isPending}
                  onClick={() => requestSubscribe("business", effectiveInterval)}
                >
                  {currentUser ? "Upgrade to Business" : plan.cta}
                </Button>
              );
            }
          } else if (plan.id === "enterprise") {
            if (isEnterprise) {
              activeBadge = "Active Role";
              ctaContent = (
                <Button variant="secondary" block href="/business/enterprise">
                  Enterprise Portal
                </Button>
              );
            } else {
              ctaContent = (
                <Button variant="secondary" block onClick={() => setSalesOpen(true)}>
                  {isBusiness ? "Request Enterprise upgrade" : plan.cta}
                </Button>
              );
            }
          }

          return (
            <Card
              key={plan.id}
              className={`flex flex-col !rounded-xl transition-[transform,border-color,box-shadow] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-2 hover:border-accent hover:shadow-[0_36px_60px_-28px_rgb(var(--nx-accent)/0.6)] ${TONE_CLASSES[plan.tone]}`}
            >
              <CardBody className="flex flex-1 flex-col">
                <div className="flex items-center justify-between">
                  <span className="flex size-10 items-center justify-center rounded-full bg-surface-2 text-accent [&_svg]:size-5">
                    {plan.icon}
                  </span>
                  {activeBadge ? (
                    <Badge tone="accent" size="sm">
                      {activeBadge}
                    </Badge>
                  ) : null}
                </div>
                <h2 className="mt-3 font-display text-lg font-semibold text-fg">{plan.name}</h2>
                <p className="text-sm text-fg-muted">{plan.tagline}</p>

                <div className="mt-4">
                  <span className="font-display text-3xl font-semibold text-fg nx-tnum">{priceDisplay}</span>
                  <span className="text-sm text-fg-muted">{priceSuffix}</span>
                  {plan.priceNote ? (
                    <p className="mt-0.5 text-xs text-fg-subtle">{plan.priceNote}</p>
                  ) : null}
                </div>

                <ul className="mt-4 flex-1 space-y-2 text-sm text-fg-muted">
                  {plan.benefits.map((benefit) => (
                    <li key={benefit} className="flex items-start gap-2">
                      <IconCheck className="mt-0.5 size-4 shrink-0 text-success" />
                      <span>{benefit}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-5">{ctaContent}</div>
              </CardBody>
            </Card>
          );
        })}
      </div>

      <p className="mt-8 text-center text-xs text-fg-subtle">
        Prices shown in AUD. Payments processed securely by Stripe — MYHitch Nexus never collects or stores your
        card details. Cancel any paid plan any time from{" "}
        <Link href="/account/subscriptions" className="text-accent hover:underline">
          Account → Subscriptions
        </Link>
        .
      </p>

      <SalesInquiryModal open={salesOpen} onClose={() => setSalesOpen(false)} isUpgrade={isBusiness} />

      <ConfirmModal
        open={Boolean(pendingChange)}
        onClose={() => setPendingChange(null)}
        onConfirm={async () => {
          if (!pendingChange) return;
          await handleSubscribe(pendingChange.plan, pendingChange.interval);
          setPendingChange(null);
        }}
        title={pendingChange ? `Switch to ${planName(pendingChange.plan)}?` : ""}
        description={
          pendingChange && activePaidSub
            ? `You're on ${activePaidSub.name} (${formatAud(activePaidSub.price.amount)}/${
                activePaidSub.interval === "annual" ? "year" : "month"
              }). Switching to ${planName(pendingChange.plan)} (${formatAud(
                planPrice(pendingChange.plan, pendingChange.interval),
              )}/${pendingChange.interval}) charges or credits a prorated amount immediately, based on time left in your current billing period — it does not start a second, separate subscription.`
            : undefined
        }
        confirmLabel="Switch & confirm"
        tone="default"
        loading={startSubscription.isPending}
      />
    </div>
  );
}

function SalesInquiryModal({
  open,
  onClose,
  isUpgrade,
}: {
  open: boolean;
  onClose: () => void;
  isUpgrade: boolean;
}) {
  const { data: currentUser } = useCurrentUser();
  const { toast } = useToast();
  const [fullName, setFullName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [company, setCompany] = React.useState("");
  const [message, setMessage] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    if (open && currentUser) {
      setFullName((current) => current || currentUser.name);
      setEmail((current) => current || currentUser.email);
    }
  }, [open, currentUser]);

  const submit = async () => {
    setSubmitting(true);
    try {
      const res = await fetch("/api/sales-inquiries/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName, email, company, message }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Could not send your enquiry.");
      }
      toast({
        title: "Thanks — our team will be in touch",
        description: isUpgrade
          ? "We've received your upgrade request. Once your plan is approved, you'll get a checkout to complete it. There's no need to register again."
          : "We've received your enquiry.",
      });
      onClose();
      setFullName("");
      setEmail("");
      setCompany("");
      setMessage("");
    } catch (err) {
      toast({
        title: "Couldn't send your enquiry",
        description: err instanceof Error ? err.message : undefined,
        tone: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isUpgrade ? "Request an Enterprise upgrade" : "Talk to sales"}
      description={
        isUpgrade
          ? "Tell us what you need. We'll follow up, agree a price, and send you a checkout to complete the upgrade."
          : "Tell us about your organisation and we'll be in touch about Nexus Enterprise."
      }
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            loading={submitting}
            disabled={!fullName.trim() || !email.trim()}
            onClick={submit}
          >
            Send enquiry
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Full name" htmlFor="sales-name" required>
          <Input id="sales-name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
        </Field>
        <Field label="Work email" htmlFor="sales-email" required>
          <Input id="sales-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Company / organisation" htmlFor="sales-company">
          <Input id="sales-company" value={company} onChange={(e) => setCompany(e.target.value)} />
        </Field>
        <Field label="What are you looking for?" htmlFor="sales-message">
          <Textarea id="sales-message" rows={3} value={message} onChange={(e) => setMessage(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
