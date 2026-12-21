// The rules for legal documents and legal matters NexBoard sends and reads
// (legal_*_v1; fields in NEXBOARD_DATA_CONTRACT.md). Pure: only node:crypto, so
// tests/nexboard.test.mjs runs it directly. server/legalDocuments.ts and
// server/nexboardLegal.ts read and write.
import { createHash } from "node:crypto";

export const ACCEPTANCE = ["none", "new_users", "everyone_at_next_sign_in"] as const;
export const PLATFORMS = ["group", "pass", "mart", "lens", "nexus", "connect", "impact", "jetnrest", "app", "business", "deal_room"];
/** The documents Nexus shows: every-platform ones and its own, Australia, English. */
const OURS = ["group", "nexus"];
export const COUNTRY = "AU";
export const LANGUAGE = "en";
/** Accepted by creators and businesses only (anyone who signs up with a role that publishes). */
export const PUBLISHER_TYPES = ["creator_agreement", "media_licensing"];

export const sha256 = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

export type VersionRow = {
  document_id: string;
  version: number;
  platform: string;
  type: string;
  title: string;
  country: string;
  language: string;
  effective_from: string;
  sha256: string;
  summary_of_changes: string | null;
  acceptance: (typeof ACCEPTANCE)[number];
  notice_days: number;
  received_at: string;
};

// --- Where each document is shown -----------------------------------------

/** The pages Nexus had a place for before NexBoard sent anything (the footer links them). */
export const PAGES: Record<string, { path: string; title: string }> = {
  terms_of_use: { path: "/terms/", title: "Terms of use" },
  privacy_policy: { path: "/privacy/", title: "Privacy policy" },
  community_guidelines: { path: "/community-guidelines/", title: "Community guidelines" },
};

/** The site path a document is shown at, or null when Nexus doesn't show it. */
export function pagePath(d: Pick<VersionRow, "document_id" | "platform" | "type" | "country" | "language">): string | null {
  if (!OURS.includes(d.platform) || d.country !== COUNTRY || d.language !== LANGUAGE) return null;
  return PAGES[d.type]?.path ?? `/legal/${d.document_id}/`;
}

/** [rows] as documents: their versions, which is live and which comes next. */
export function documentsOf<T extends Pick<VersionRow, "document_id" | "version" | "effective_from">>(rows: T[], now = Date.now()) {
  const byId = new Map<string, T[]>();
  for (const r of rows) byId.set(r.document_id, [...(byId.get(r.document_id) ?? []), r]);
  return [...byId.values()].map((versions) => {
    const started = versions.filter((v) => Date.parse(v.effective_from) <= now);
    // The highest version that has started: an older one that arrives late never replaces it.
    const live = started.reduce<T | null>((a, b) => (!a || b.version > a.version ? b : a), null);
    const next =
      versions
        .filter((v) => Date.parse(v.effective_from) > now && v.version > (live?.version ?? 0))
        .sort((a, b) => Date.parse(a.effective_from) - Date.parse(b.effective_from) || b.version - a.version)[0] ?? null;
    const latest = versions.reduce((a, b) => (b.version > a.version ? b : a));
    return { versions, live, next, latest };
  });
}

/** stored, scheduled or live, for one version. */
export function statusOf(row: VersionRow, rows: VersionRow[], now = Date.now()): "stored" | "scheduled" | "live" {
  if (!pagePath(row)) return "stored";
  const doc = documentsOf(rows.filter((r) => r.document_id === row.document_id), now)[0];
  if (doc?.live?.version === row.version) return "live";
  if (Date.parse(row.effective_from) > now && row.version > (doc?.live?.version ?? 0)) return "scheduled";
  return "stored";
}

/** The one live version for a page: Nexus's own before an every-platform one, then the latest to start. */
export function pick<T extends Pick<VersionRow, "platform" | "effective_from">>(live: T[]): T | null {
  return [...live].sort((a, b) => (a.platform === "nexus" ? 0 : 1) - (b.platform === "nexus" ? 0 : 1) || Date.parse(b.effective_from) - Date.parse(a.effective_from))[0] ?? null;
}

/**
 * Pages that show legal wording NexBoard did not send, or a placeholder where its
 * document will go. A page leaves the list once NexBoard's version of it is live.
 */
export function handTyped(liveTypes: Set<string>): { path: string; title: string }[] {
  const pages = Object.entries(PAGES)
    .filter(([type]) => !liveTypes.has(type))
    .map(([, p]) => ({ path: p.path, title: `${p.title} (shows "being prepared" until NexBoard sends it)` }));
  if (!liveTypes.has("copyright_policy")) {
    pages.push({ path: "/video/{id}/ (Report a copyright claim)", title: "Copyright claim declarations typed into the claim form" });
  }
  return pages;
}

// --- Receiving a document --------------------------------------------------

let names: { region: Intl.DisplayNames; language: Intl.DisplayNames } | undefined;
/** A real ISO 3166 country / ISO 639 language: one the runtime can name. */
function known(kind: "region" | "language", code: string) {
  names ??= {
    region: new Intl.DisplayNames(["en"], { type: "region", fallback: "none" }),
    language: new Intl.DisplayNames(["en"], { type: "language", fallback: "none" }),
  };
  // ZZ is ICU's "Unknown Region", not a country.
  if (kind === "region" && code === "ZZ") return false;
  try {
    return Boolean(names[kind].of(code));
  } catch {
    return false;
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isTime = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v) && !Number.isNaN(Date.parse(v));
const text = (v: unknown, max: number): v is string => typeof v === "string" && v.trim().length > 0 && v.length <= max;

export type DocumentRow = Omit<VersionRow, "received_at"> & { send_id: string; body: string; approved_at: string | null };
type Head = { sendId: string; documentId: string; version: number };
export type ParsedDocument =
  | { error: string }
  | { refusal: { code: string; reason: string }; head: Head }
  | { row: DocumentRow; head: Head };

/** The document in [b]: { error } when it isn't one (400), { refusal } when it is and can't
 * be taken (200, "refused"), else the row to store. */
export function parseDocument(b: unknown): ParsedDocument {
  if (!b || typeof b !== "object" || Array.isArray(b)) return { error: "The body must be a document." };
  const d = b as Record<string, unknown>;
  if (!text(d.sendId, 200)) return { error: "sendId is required." };
  if (!UUID.test(String(d.documentId ?? ""))) return { error: "documentId must be a UUID." };
  const version = d.version;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1 || version > 1_000_000) return { error: "version must be a whole number from 1." };
  if (typeof d.type !== "string" || !/^[a-z0-9][a-z0-9_]{0,59}$/.test(d.type)) return { error: "type must be lower case letters, digits and _." };
  if (!text(d.title, 300)) return { error: "title is required (up to 300 characters)." };
  if (!isTime(d.effectiveFrom)) return { error: "effectiveFrom must be an ISO time." };
  if (typeof d.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(d.sha256)) return { error: "sha256 must be 64 lower-case hex characters." };
  if (!ACCEPTANCE.includes(d.acceptance as (typeof ACCEPTANCE)[number])) return { error: `acceptance must be one of ${ACCEPTANCE.join(", ")}.` };
  const noticeDays = d.noticeDays ?? 0;
  if (typeof noticeDays !== "number" || !Number.isInteger(noticeDays) || noticeDays < 0 || noticeDays > 365) return { error: "noticeDays must be a whole number from 0 to 365." };
  if (d.group !== undefined && typeof d.group !== "boolean") return { error: "group must be true or false." };
  if (d.platform != null && !PLATFORMS.includes(d.platform as string)) return { error: `platform must be one of ${PLATFORMS.join(", ")}.` };
  if (d.summaryOfChanges != null && (typeof d.summaryOfChanges !== "string" || d.summaryOfChanges.length > 8000)) return { error: "summaryOfChanges can be up to 8000 characters." };
  if (d.approvedAt != null && !isTime(d.approvedAt)) return { error: "approvedAt must be an ISO time." };

  const head = { sendId: d.sendId, documentId: String(d.documentId).toLowerCase(), version };
  const refused = (code: string, reason: string) => ({ refusal: { code, reason }, head });
  const body = d.body;
  if (typeof body !== "string" || !body.trim()) return refused("invalid_body", "The document has no text.");
  if (body.length > 1_000_000) return refused("invalid_body", "The text is over 1,000,000 characters.");
  if (body.includes("\u0000")) return refused("invalid_body", "The text has a character that can't be stored.");
  if (sha256(body) !== d.sha256) return refused("hash_mismatch", "The text doesn't match its SHA-256.");
  if (typeof d.country !== "string" || !/^[A-Z]{2}$/.test(d.country) || !known("region", d.country)) return refused("unknown_country", `${String(d.country).slice(0, 20)} isn't an ISO 3166 country.`);
  if (typeof d.language !== "string" || !/^[a-z]{2}$/.test(d.language) || !known("language", d.language)) return refused("unknown_language", `${String(d.language).slice(0, 20)} isn't an ISO 639-1 language.`);
  return {
    head,
    row: {
      document_id: head.documentId,
      version,
      send_id: d.sendId,
      platform: d.group ? "group" : typeof d.platform === "string" ? d.platform : "nexus",
      type: d.type,
      title: d.title.trim(),
      country: d.country,
      language: d.language,
      effective_from: new Date(d.effectiveFrom).toISOString(),
      body,
      sha256: d.sha256,
      summary_of_changes: typeof d.summaryOfChanges === "string" ? d.summaryOfChanges.trim() || null : null,
      acceptance: d.acceptance as VersionRow["acceptance"],
      notice_days: noticeDays,
      approved_at: isTime(d.approvedAt) ? new Date(d.approvedAt).toISOString() : null,
    },
  };
}

// --- Matters ---------------------------------------------------------------

export const DECISIONS = ["uphold", "reject", "remove_content", "restore_content", "suspend_account", "reinstate_account", "refund",
  "request_information", "refer_to_connect_lawyer", "close"];

export type MatterStatus = "open" | "waiting" | "decided" | "closed";
export type Matter = {
  matterId: string;
  kind: string;
  status: MatterStatus;
  openedAt: string;
  updatedAt: string;
  dueAt: string | null;
  dueReason: string | null;
  risk: "low" | "medium" | "high" | "urgent";
  summary: string;
  subject: { type: string; id: string };
  actions: string[];
  decisionId: string | null;
  /** When it closed (for the 90-day window); not sent. */
  closedAt: string | null;
};

export type LastDecision = { decisionId: string; receivedAt: string } | null;
const iso = (t: string | Date) => new Date(t).toISOString();
const later = (a: string, b?: string | null) => (b && Date.parse(b) > Date.parse(a) ? iso(b) : iso(a));

export type CopyrightIn = {
  id: string;
  status: "open" | "counter-notice-received" | "escalated" | "upheld" | "rejected" | "restored";
  videoId: string;
  createdAt: string;
  updatedAt: string;
  decidedAt: string | null;
  restorationEligibleAt: string | null;
};

/** A copyright case (copyright_cases) as a matter. */
export function copyrightMatter(c: CopyrightIn, last: LastDecision): Matter {
  const closed = c.status === "upheld" || c.status === "rejected" || c.status === "restored";
  const counter = c.status === "counter-notice-received";
  const status: MatterStatus = closed ? "closed" : last ? "decided" : counter ? "waiting" : "open";
  return {
    matterId: `copyright:${c.id}`,
    kind: "copyright_claim",
    status,
    openedAt: iso(c.createdAt),
    updatedAt: later(c.updatedAt, last?.receivedAt),
    dueAt: counter && c.restorationEligibleAt ? iso(c.restorationEligibleAt) : null,
    dueReason: counter && c.restorationEligibleAt ? "End of the counter-notice window: the video may be restored after this unless the claimant goes to court." : null,
    risk: c.status === "escalated" ? "high" : "medium",
    summary: counter ? "Copyright claim on a video, answered by the creator with a counter-notice" : "Copyright claim on a published video",
    subject: { type: "video", id: c.videoId },
    actions: closed ? [] : counter ? ["uphold", "restore_content", "reject", "request_information", "close"] : ["uphold", "reject", "request_information", "close"],
    decisionId: last?.decisionId ?? null,
    closedAt: closed ? iso(c.decidedAt ?? c.updatedAt) : null,
  };
}

export type ReportIn = {
  id: string;
  kind: "content" | "comment" | "live" | "copyright" | "channel" | "campaign";
  queue: string;
  targetId: string;
  status: "open" | "actioned" | "escalated" | "dismissed";
  priority: "low" | "normal" | "high" | "urgent";
  reasons: string[];
  reportCount: number;
  createdAt: string;
  updatedAt: string;
};

const NOUN: Record<ReportIn["kind"], string> = { content: "video", comment: "comment", live: "live stream", copyright: "video", channel: "channel", campaign: "ad campaign" };
const SUBJECT: Record<ReportIn["kind"], string> = { content: "video", comment: "other", live: "video", copyright: "video", channel: "account", campaign: "campaign" };

/** A report or live incident (moderation_queue) as a matter. */
export function reportMatter(r: ReportIn, last: LastDecision): Matter {
  const closed = r.status === "actioned" || r.status === "dismissed";
  const child = r.reasons.includes("child-safety");
  const removable = r.kind === "content" || r.kind === "comment";
  const reasons = r.reasons.length ? `: ${r.reasons.join(", ")}` : "";
  return {
    matterId: `report:${r.id}`,
    kind: child ? "child_safety_report" : "complaint",
    status: closed ? "closed" : last ? "decided" : "open",
    openedAt: iso(r.createdAt),
    updatedAt: later(r.updatedAt, last?.receivedAt),
    dueAt: null,
    dueReason: null,
    risk: child || r.priority === "urgent" ? "urgent" : r.priority === "high" || r.status === "escalated" ? "high" : r.priority === "low" ? "low" : "medium",
    summary: r.queue === "live-incident"
      ? `Incident reported on a ${NOUN[r.kind]}`
      : `${r.reportCount > 1 ? `${r.reportCount} reports` : "Report"} about a ${NOUN[r.kind]}${reasons}`,
    subject: { type: SUBJECT[r.kind], id: r.targetId },
    actions: closed ? [] : [...(removable ? ["remove_content"] : []), "reject", "suspend_account", "request_information", "close"],
    decisionId: last?.decisionId ?? null,
    closedAt: closed ? iso(r.updatedAt) : null,
  };
}

/** Open, waiting and decided matters, plus (with `all`) those closed in the last 90 days;
 * only those changed at or after `since`. Newest change first. */
export function listed(matters: Matter[], all: boolean, since: string | null, now = Date.now()): Matter[] {
  const cutoff = now - 90 * 86_400_000;
  return matters
    .filter((m) => (m.status !== "closed" ? true : all && Date.parse(m.closedAt ?? m.updatedAt) >= cutoff))
    .filter((m) => !since || Date.parse(m.updatedAt) >= Date.parse(since))
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || (a.matterId < b.matterId ? -1 : 1));
}

/** A matter as legal_matters_v1 sends it. */
export function matterItem(m: Matter): Omit<Matter, "closedAt"> {
  const { closedAt, ...item } = m;
  void closedAt;
  return item;
}

export type Decision = { decisionId: string; action: string; amountCents: number | null; reasons: string; messageToParties: string; decidedAt: string | null };

/** The decision in [b], or what is wrong with it (a 400). */
export function parseDecision(b: unknown): { decision: Decision } | { error: string } {
  if (!b || typeof b !== "object" || Array.isArray(b)) return { error: "The body must be a decision." };
  const d = b as Record<string, unknown>;
  if (!text(d.decisionId, 200)) return { error: "decisionId is required." };
  if (typeof d.action !== "string" || !DECISIONS.includes(d.action)) return { error: `action must be one of ${DECISIONS.join(", ")}.` };
  if (d.amountCents != null && (typeof d.amountCents !== "number" || !Number.isInteger(d.amountCents) || d.amountCents < 0)) return { error: "amountCents must be a whole number of cents." };
  for (const k of ["reasons", "messageToParties"]) {
    if (d[k] != null && (typeof d[k] !== "string" || (d[k] as string).length > 8000)) return { error: `${k} can be up to 8000 characters.` };
  }
  if (d.decidedAt != null && !isTime(d.decidedAt)) return { error: "decidedAt must be an ISO time." };
  return {
    decision: {
      decisionId: d.decisionId,
      action: d.action,
      amountCents: (d.amountCents as number | null | undefined) ?? null,
      reasons: typeof d.reasons === "string" ? d.reasons.trim() : "",
      messageToParties: typeof d.messageToParties === "string" ? d.messageToParties.trim() : "",
      decidedAt: isTime(d.decidedAt) ? iso(d.decidedAt) : null,
    },
  };
}

// --- Notices of a changed document (legal_document_v1 noticeDays, summaryOfChanges) ----

const DAY = 86_400_000;
export const NOTICE_BATCH = 200; // emails a run; the rest go on the next run
export const NOTICE_MAX_ATTEMPTS = 5;

/** Whether [v] needs a notice now: Nexus shows it, noticeDays > 0, it says what changed,
 * and it has not taken effect yet (after that a notice is no longer a notice). */
export const noticeDue = (v: VersionRow, now = Date.now()) =>
  v.notice_days > 0 && Boolean(v.summary_of_changes) && Boolean(pagePath(v)) && Date.parse(v.effective_from) > now;

/** True when the notice goes out later than noticeDays before effectiveFrom. */
export const noticeLate = (v: VersionRow, now = Date.now()) => now > Date.parse(v.effective_from) - v.notice_days * DAY;

export type NoticeAccount = { id: string; email: string; status: string; created_at: string; publisher: boolean };
export type Recipient = { accountId: string; email: string };

/** Who to notify of [v]: accounts made before it arrived, not closed, not noticed of it yet,
 * one per address; for a publisher's agreement, only accounts that publish. */
export function noticeRecipients(accounts: NoticeAccount[], noticed: string[], v: VersionRow): Recipient[] {
  const seen = new Set(noticed.map((e) => e.toLowerCase()));
  const out: Recipient[] = [];
  for (const a of accounts) {
    const email = a.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+$/.test(email) || seen.has(email) || a.status === "closed") continue;
    if (!(Date.parse(a.created_at) < Date.parse(v.received_at))) continue;
    if (PUBLISHER_TYPES.includes(v.type) && !a.publisher) continue;
    seen.add(email);
    out.push({ accountId: a.id, email });
  }
  return out;
}

const SYDNEY_DATE = new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", day: "numeric", month: "long", year: "numeric" });
const escHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export type NoticeMail = { subject: string; text: string; html: string };

/** The notice email for [v]; [url] is the page that shows it. */
export function noticeEmail(v: VersionRow, url: string | null): NoticeMail {
  const when = SYDNEY_DATE.format(new Date(v.effective_from));
  const subject = `Changes to our ${v.title}`;
  const summary = v.summary_of_changes ?? "";
  return {
    subject,
    text: `We're changing our ${v.title}. The new version applies from ${when}.\n\nWhat's changing:\n${summary}\n${url ? `\nRead it: ${url}\n` : ""}`,
    html: `<p>We're changing our ${escHtml(v.title)}. The new version applies from <strong>${escHtml(when)}</strong>.</p>
<p><strong>What's changing</strong></p><p style="white-space:pre-line">${escHtml(summary)}</p>${url ? `\n<p><a href="${escHtml(url)}">Read the ${escHtml(v.title)}</a></p>` : ""}`,
  };
}

/** Where notices are recorded (legal_notices): one row per address per version. */
export type NoticeStore = {
  dueVersions(): Promise<VersionRow[]>;
  accounts(): Promise<NoticeAccount[]>;
  noticed(v: VersionRow): Promise<string[]>;
  /** Failed sends of [v] claimed back ('sending'), at most [limit]. */
  retry(v: VersionRow, limit: number): Promise<Recipient[]>;
  /** Claims [r] for [v] ('sending'); false when a row is already there. */
  claim(v: VersionRow, r: Recipient): Promise<boolean>;
  mark(v: VersionRow, email: string, sent: boolean): Promise<void>;
};
export type SendNotice = (to: string, mail: NoticeMail) => Promise<{ sent: boolean }>;

/** Sends every notice that is due. Each address is claimed before its email goes, so a retry
 * or two runs at once never email twice; a row left at 'sending' is never sent again.
 * With no mailer ([send] null) nothing is claimed: `waiting` counts who would be emailed. */
export async function runNotices(
  store: NoticeStore,
  send: SendNotice | null,
  pageUrl: (v: VersionRow) => string | null,
  { now = Date.now(), batch = NOTICE_BATCH } = {},
) {
  const versions = (await store.dueVersions()).filter((v) => noticeDue(v, now));
  const out = { versions: versions.length, sent: 0, failed: 0, late: 0, waiting: 0 };
  if (!versions.length) return out;
  const accounts = await store.accounts();
  let left = batch;
  for (const v of versions) {
    if (!send) {
      out.waiting += noticeRecipients(accounts, await store.noticed(v), v).length;
      continue;
    }
    if (left <= 0) break;
    const mine = await store.retry(v, left);
    for (const r of noticeRecipients(accounts, await store.noticed(v), v).slice(0, Math.max(0, left - mine.length))) {
      if (await store.claim(v, r)) mine.push(r);
    }
    if (mine.length && noticeLate(v, now)) out.late += mine.length;
    const mail = noticeEmail(v, pageUrl(v));
    for (const r of mine) {
      const { sent } = await send(r.email, mail);
      await store.mark(v, r.email, sent);
      out[sent ? "sent" : "failed"] += 1;
    }
    left -= mine.length;
  }
  return out;
}
