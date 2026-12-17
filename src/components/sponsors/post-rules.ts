// The Exchange Hub's rules for a post, checked before anything is sent. The hub cuts text
// that is too long without saying so, so the form must never let it get that far.
import type { NewPost, PostKind } from "./exchange";

export const LIMIT = {
  title: 120,
  body: 2000,
  city: 80,
  packageName: 60,
  gives: 300,
  packages: 6,
  cents: 100_000_000,
  closesInDays: 366,
};

export interface PackageDraft {
  key: number;
  name: string;
  price: string;
  gives: string;
}

export interface PostDraft {
  kind: PostKind;
  title: string;
  body: string;
  needs: string[];
  lookingFor: string[];
  budget: string;
  packages: PackageDraft[];
  closesOn: string;
  city: string;
  itemId: string;
}

export const EMPTY_DRAFT: PostDraft = {
  kind: "wanted",
  title: "",
  body: "",
  needs: [],
  lookingFor: [],
  budget: "",
  packages: [],
  closesOn: "",
  city: "",
  itemId: "",
};

/** Keyed by draft field, or `name-<key>` / `price-<key>` inside a package. */
export type PostErrors = Record<string, string>;

/** yyyy-MM-dd in the person's own time zone, `days` from today. */
export function dayFromNow(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");
}

/** Dollars as typed ("1,250" or "$1250.50") to whole cents; null if it can't be sent. */
export function toCents(dollars: string): number | null {
  const clean = dollars.replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const cents = Math.round(Number(clean) * 100);
  return cents <= LIMIT.cents ? cents : null;
}

const MONEY = "Enter an amount in dollars, up to $1,000,000.";

/** The post to send, and what has to be fixed first. Fields for other types are left out. */
export function checkPost(draft: PostDraft): { post: NewPost; errors: PostErrors } {
  const errors: PostErrors = {};
  const post: NewPost = { kind: draft.kind, title: draft.title.trim() };

  if (post.title.length < 3) errors.title = "Use at least 3 characters.";
  if (draft.body.trim()) post.body = draft.body.trim();

  if (draft.kind === "project") {
    if (!draft.lookingFor.length) errors.lookingFor = "Choose at least one.";
    post.lookingFor = draft.lookingFor;
  } else {
    if (!draft.needs.length) errors.needs = "Choose at least one.";
    post.needs = draft.needs;
  }

  if (draft.budget.trim()) {
    const cents = toCents(draft.budget);
    if (cents === null) errors.budget = MONEY;
    else post.budgetCents = cents;
  }

  if (draft.kind === "wanted" && draft.packages.length) {
    const seen = new Set<string>();
    post.packages = draft.packages.map((item) => {
      const name = item.name.trim();
      const cents = toCents(item.price);
      if (!name) errors[`name-${item.key}`] = "Give this package a name.";
      else if (seen.has(name.toLowerCase())) errors[`name-${item.key}`] = "Each package needs its own name.";
      seen.add(name.toLowerCase());
      if (cents === null) errors[`price-${item.key}`] = MONEY;
      return { name, cents: cents ?? 0, ...(item.gives.trim() ? { gives: item.gives.trim() } : {}) };
    });
  }

  if (draft.closesOn) {
    if (draft.closesOn < dayFromNow(0) || draft.closesOn > dayFromNow(LIMIT.closesInDays)) {
      errors.closesOn = "Choose a date from today up to a year ahead.";
    } else {
      post.closesOn = draft.closesOn;
    }
  }
  if (draft.city.trim()) post.city = draft.city.trim();
  if (draft.itemId) post.itemId = draft.itemId;
  return { post, errors };
}
