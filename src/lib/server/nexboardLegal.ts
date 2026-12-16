// Server-only. Legal documents, acceptances and matters for NexBoard (legal_*_v1; fields in
// NEXBOARD_DATA_CONTRACT.md). Rules: lib/nexboard/legalRules.ts.
//
// Matters are read from what Nexus's admin pages already handle: copyright_cases
// (copyright claims and counter-notices) and moderation_queue's 'reported' and
// 'live-incident' queues (user reports, child safety reports). A decision from NexBoard
// is kept in legal_matter_decisions and written to the audit log, which the admin
// "Audit logs" page lists. Copyright uphold / reject / restore and removing reported
// content are carried out with the same functions the admin pages use; every other
// action is left to an admin, with the step to take in the audit entry.
import "server-only";
import { query, queryOne } from "./db";
import { allVersions } from "./legalDocuments";
import { decideCopyrightCase } from "./copyright";
import { actionModerationItem, recordAudit } from "./moderation";
import {
  copyrightMatter,
  documentsOf,
  handTyped,
  matterItem,
  pagePath,
  reportMatter,
  statusOf,
  type CopyrightIn,
  type Decision,
  type DocumentRow,
  type LastDecision,
  type Matter,
  type ReportIn,
  type VersionRow,
} from "@/lib/nexboard/legalRules";
import { SITE_URL } from "@/lib/utils";

const iso = (v: Date | string | null) => (v ? new Date(v).toISOString() : null);
export const pageUrl = (d: VersionRow) => {
  const path = pagePath(d);
  return path ? SITE_URL + path : null;
};

// --- Documents -------------------------------------------------------------

/** Stores a version (kept as it is if it's already here). `version_exists` when the same
 * version came with other text; `send_id_used` when the sendId named another document. */
export async function storeDocument(row: DocumentRow) {
  const used = await queryOne<{ document_id: string; version: number }>(
    `select document_id, version from legal_document_versions where send_id = $1`,
    [row.send_id],
  );
  if (used && (used.document_id !== row.document_id || used.version !== row.version)) return { outcome: "send_id_used" as const };
  await query(
    `insert into legal_document_versions (document_id, version, send_id, platform, type, title, country, language, effective_from,
       body, sha256, summary_of_changes, acceptance, notice_days, approved_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
     on conflict do nothing`,
    [row.document_id, row.version, row.send_id, row.platform, row.type, row.title, row.country, row.language, row.effective_from,
      row.body, row.sha256, row.summary_of_changes, row.acceptance, row.notice_days, row.approved_at],
  );
  const rows = await allVersions();
  const kept = rows.find((r) => r.document_id === row.document_id && r.version === row.version);
  if (!kept) return { outcome: "send_id_used" as const };
  if (kept.sha256 !== row.sha256) return { outcome: "version_exists" as const };
  return { outcome: "stored" as const, status: statusOf(kept, rows), pageUrl: pageUrl(kept) };
}

export async function listDocuments() {
  const docs = documentsOf(await allVersions()).slice(0, 500);
  const live = docs.map((d) => d.live).filter((v): v is VersionRow => Boolean(v && pagePath(v)));
  return {
    documents: docs.map((d) => {
      const shown = d.live ?? d.latest;
      const liveV = d.live && statusOf(d.live, d.versions) === "live" ? d.live : null;
      const next = d.next && statusOf(d.next, d.versions) === "scheduled" ? d.next : null;
      return {
        documentId: shown.document_id,
        platform: shown.platform,
        type: shown.type,
        title: shown.title,
        country: shown.country,
        language: shown.language,
        versions: d.versions.map((v) => ({ version: v.version, sha256: v.sha256, effectiveFrom: iso(v.effective_from), receivedAt: iso(v.received_at) })),
        liveVersion: liveV?.version ?? null,
        liveSha256: liveV?.sha256 ?? null,
        scheduledVersion: next?.version ?? null,
        pageUrl: pageUrl(shown),
      };
    }),
    handTyped: handTyped(new Set(live.map((v) => v.type))),
  };
}

/** Per version that asks for acceptance: how many accounts accepted it and how many still
 * have to. Only a document's live version is still asked for. Counts only, never who. */
export async function acceptanceCounts() {
  const rows = await query<{ document_id: string; version: number; accepted: string; pending: string; last_accepted_at: Date | null }>(
    `with started as (
       select v.document_id, v.version, v.type, v.acceptance, v.effective_from,
              v.version = max(v.version) over (partition by v.document_id) as live
       from legal_document_versions v
       where v.effective_from <= now() and v.platform in ('group', 'nexus') and v.country = 'AU' and v.language = 'en'
     )
     select s.document_id, s.version,
       (select count(*) from legal_acceptances a where a.document_id = s.document_id and a.version = s.version) as accepted,
       (select max(a.accepted_at) from legal_acceptances a where a.document_id = s.document_id and a.version = s.version) as last_accepted_at,
       case when not s.live then 0 else (
         select count(*) from accounts p
         where p.status <> 'closed'
           and (s.acceptance = 'everyone_at_next_sign_in' or p.created_at >= s.effective_from)
           and (s.type not in ('creator_agreement', 'media_licensing')
                or exists (select 1 from account_roles r where r.account_id = p.id and r.role <> 'viewer'))
           and not exists (select 1 from legal_acceptances a
                           where a.account_id = p.id and a.document_id = s.document_id and a.version = s.version)
       ) end as pending
     from started s
     where s.acceptance <> 'none'
     order by s.document_id, s.version`,
  );
  return rows.map((r) => ({
    documentId: r.document_id,
    version: r.version,
    accountsInScope: Number(r.accepted) + Number(r.pending),
    accepted: Number(r.accepted),
    pending: Number(r.pending),
    lastAcceptedAt: iso(r.last_accepted_at),
  }));
}

// --- Matters ---------------------------------------------------------------

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type CopyrightDb = { id: string; status: CopyrightIn["status"]; video_id: string; created_at: Date; updated_at: Date; decided_at: Date | null; restoration_eligible_at: Date | null };
type ReportDb = { id: string; kind: ReportIn["kind"]; queue: string; target_id: string; status: ReportIn["status"]; priority: ReportIn["priority"]; report_reasons: string[]; report_count: number; created_at: Date; updated_at: Date };

const COPYRIGHT = `select id, status, video_id, created_at, updated_at, decided_at, restoration_eligible_at from copyright_cases`;
const REPORTS = `select id, kind, queue, target_id, status, priority, report_reasons, report_count, created_at, updated_at
  from moderation_queue where queue in ('reported', 'live-incident')`;

const toCopyright = (c: CopyrightDb, last: LastDecision) =>
  copyrightMatter({
    id: c.id, status: c.status, videoId: c.video_id, createdAt: c.created_at.toISOString(), updatedAt: c.updated_at.toISOString(),
    decidedAt: iso(c.decided_at), restorationEligibleAt: iso(c.restoration_eligible_at),
  }, last);
const toReport = (r: ReportDb, last: LastDecision) =>
  reportMatter({
    id: r.id, kind: r.kind, queue: r.queue, targetId: r.target_id, status: r.status, priority: r.priority, reasons: r.report_reasons,
    reportCount: r.report_count, createdAt: r.created_at.toISOString(), updatedAt: r.updated_at.toISOString(),
  }, last);

async function lastDecisions(matterIds?: string[]): Promise<Map<string, LastDecision>> {
  const rows = await query<{ matter_id: string; decision_id: string; received_at: Date }>(
    `select distinct on (matter_id) matter_id, decision_id, received_at from legal_matter_decisions
     where status <> 'refused' and ($1::text[] is null or matter_id = any ($1))
     order by matter_id, received_at desc`,
    [matterIds ?? null],
  );
  return new Map(rows.map((r) => [r.matter_id, { decisionId: r.decision_id, receivedAt: r.received_at.toISOString() }]));
}

/** Every matter still open, and those that closed in the last 90 days. */
export async function loadMatters(): Promise<Matter[]> {
  const [cases, reports, last] = await Promise.all([
    query<CopyrightDb>(`${COPYRIGHT} where status not in ('upheld', 'rejected', 'restored') or coalesce(decided_at, updated_at) > now() - interval '90 days'`),
    query<ReportDb>(`${REPORTS} and (status in ('open', 'escalated') or updated_at > now() - interval '90 days')`),
    lastDecisions(),
  ]);
  return [
    ...cases.map((c) => toCopyright(c, last.get(`copyright:${c.id}`) ?? null)),
    ...reports.map((r) => toReport(r, last.get(`report:${r.id}`) ?? null)),
  ];
}

export async function matterById(matterId: string): Promise<Matter | null> {
  const [source, id] = matterId.split(/:(.*)/s);
  if (!id || !UUID.test(id)) return null;
  const last = (await lastDecisions([matterId])).get(matterId) ?? null;
  if (source === "copyright") {
    const c = await queryOne<CopyrightDb>(`${COPYRIGHT} where id = $1`, [id]);
    return c ? toCopyright(c, last) : null;
  }
  if (source === "report") {
    const r = await queryOne<ReportDb>(`${REPORTS} and id = $1`, [id]);
    return r ? toReport(r, last) : null;
  }
  return null;
}

/** The whole case, for the lawyer only (legal_matter_v1). */
export async function matterDetail(m: Matter) {
  const id = m.matterId.slice(m.matterId.indexOf(":") + 1);
  const history = async (targets: string[]) =>
    (await query<{ created_at: Date; action: string; reason: string }>(
      `select created_at, action, reason from audit_log where target_id = any ($1) order by created_at, id`,
      [targets],
    )).map((h) => ({ at: h.created_at.toISOString(), step: h.reason ? `${h.action}: ${h.reason}` : h.action }));

  if (m.matterId.startsWith("copyright:")) {
    const c = await queryOne<{
      claimant_name: string; claimant_organization: string | null; work_description: string; infringement_description: string;
      counter_notice_statement: string | null; counter_notice_submitted_at: Date | null; counter_notice_account_id: string | null;
      channel_name: string; created_at: Date;
    }>(
      `select c.claimant_name, c.claimant_organization, c.work_description, c.infringement_description, c.counter_notice_statement,
              c.counter_notice_submitted_at, c.counter_notice_account_id, o.name as channel_name, c.created_at
       from copyright_cases c join organizations o on o.id = c.channel_id where c.id = $1`,
      [id],
    );
    if (!c) throw new Error(`copyright case ${id} vanished`);
    return {
      ...matterItem(m),
      parties: [
        { role: "claimant", name: c.claimant_organization ? `${c.claimant_name} (${c.claimant_organization})` : c.claimant_name, accountId: null },
        { role: "creator", name: c.channel_name, accountId: c.counter_notice_account_id },
      ],
      statements: [
        { at: c.created_at.toISOString(), role: "claimant", text: `The work: ${c.work_description}\n\nThe infringement: ${c.infringement_description}` },
        ...(c.counter_notice_statement && c.counter_notice_submitted_at
          ? [{ at: c.counter_notice_submitted_at.toISOString(), role: "creator", text: c.counter_notice_statement }]
          : []),
      ],
      evidence: [],
      history: await history([id]),
      amountCents: null,
      currency: null,
    };
  }

  const r = await queryOne<{ target_id: string; notes: string; created_at: Date; channel_name: string | null; channel_id: string | null }>(
    `select q.target_id, q.notes, q.created_at, o.name as channel_name, q.channel_id
     from moderation_queue q left join organizations o on o.id = q.channel_id where q.id = $1`,
    [id],
  );
  if (!r) throw new Error(`moderation item ${id} vanished`);
  return {
    ...matterItem(m),
    parties: r.channel_name ? [{ role: "respondent", name: r.channel_name, accountId: null }] : [],
    // What the reporters wrote, one line per report (moderation.ts reportVideo()); who
    // reported is not recorded.
    statements: r.notes
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((text) => ({ at: r.created_at.toISOString(), role: "claimant", text })),
    evidence: [],
    history: await history([id, r.target_id]),
    amountCents: null,
    currency: null,
  };
}

// --- Decisions -------------------------------------------------------------

const LEGAL = { id: null, name: "MYHitch Legal (NexBoard)", roles: [] as string[] };

type DecisionRow = {
  decision_id: string; matter_id: string; action: string; status: "carried_out" | "in_progress" | "refused";
  carried_out_at: Date | null; refusal_code: string | null; refusal_reason: string | null; manual_steps: string[];
};

/** What an admin still has to do when Nexus can't carry the action out by itself. */
function manualStep(m: Matter, d: Decision): string {
  const where = m.matterId.startsWith("copyright:") ? "Admin > Reports (copyright cases)" : "Admin > Reviews (moderation queue)";
  const what: Record<string, string> = {
    uphold: "uphold the claim", reject: "reject it", remove_content: "remove the content", restore_content: "restore the content",
    suspend_account: "suspend the account responsible", reinstate_account: "reinstate the account", refund: "refund the payment in Stripe",
    request_information: "ask the people involved for more information", refer_to_connect_lawyer: "refer the people involved to a lawyer on MYHitch Connect",
    close: "close the case",
  };
  const amount = d.action === "refund" && d.amountCents != null ? ` (${(d.amountCents / 100).toFixed(2)})` : "";
  const message = d.messageToParties ? ` Tell the people involved: "${d.messageToParties}"` : "";
  return `In ${where}, ${what[d.action] ?? d.action}${amount} for ${m.matterId}.${message}`;
}

/** Carries out what Nexus can do by itself; false when a person has to. */
async function carryOut(m: Matter, d: Decision): Promise<boolean> {
  const id = m.matterId.slice(m.matterId.indexOf(":") + 1);
  const reason = d.reasons || `Decided by MYHitch Legal (${d.decisionId}).`;
  if (m.matterId.startsWith("copyright:")) {
    const decision = d.action === "uphold" ? "uphold" : d.action === "reject" ? "reject-claim" : d.action === "restore_content" ? "restore" : null;
    if (!decision) return false;
    return (await decideCopyrightCase(LEGAL, id, decision, reason)).outcome === "success";
  }
  if (d.action === "remove_content" && m.actions.includes("remove_content")) {
    return (await actionModerationItem(LEGAL, id, "remove", reason)).outcome === "success";
  }
  return false;
}

async function decisionData(row: DecisionRow) {
  const after = await matterById(row.matter_id);
  return {
    decisionId: row.decision_id,
    matterId: row.matter_id,
    action: row.action,
    status: row.status,
    carriedOutAt: iso(row.carried_out_at),
    matterStatus: after?.status ?? "closed",
    refusal: row.status === "refused" ? { code: row.refusal_code, reason: row.refusal_reason } : null,
    manualSteps: row.manual_steps,
  };
}

/** Takes one decision once: a decisionId sent again returns the same answer and does nothing. */
export async function decide(m: Matter, d: Decision): Promise<{ conflict: true } | { data: Awaited<ReturnType<typeof decisionData>> }> {
  const find = () => queryOne<DecisionRow>(`select * from legal_matter_decisions where decision_id = $1`, [d.decisionId]);
  const prior = await find();
  if (prior) return prior.matter_id === m.matterId && prior.action === d.action ? { data: await decisionData(prior) } : { conflict: true };

  const refused =
    m.status === "closed"
      ? { code: "matter_closed", reason: "This matter is already closed on Nexus." }
      : !m.actions.includes(d.action)
        ? { code: "action_not_allowed", reason: `${d.action} is not an action Nexus can take on this matter. It can: ${m.actions.join(", ")}.` }
        : null;
  const step = refused ? null : manualStep(m, d);
  const inserted = await query(
    `insert into legal_matter_decisions (decision_id, matter_id, action, amount_cents, reasons, message_to_parties, decided_at,
       status, refusal_code, refusal_reason, manual_steps)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     on conflict (decision_id) do nothing returning decision_id`,
    [d.decisionId, m.matterId, d.action, d.amountCents, d.reasons, d.messageToParties, d.decidedAt,
      refused ? "refused" : "in_progress", refused?.code ?? null, refused?.reason ?? null, step ? [step] : []],
  );

  if (inserted.length && !refused) {
    // Stored as in_progress first, so a failure half way is never carried out twice.
    let done = false;
    try {
      done = await carryOut(m, d);
    } catch (err) {
      console.error(`[nexboard] decision ${d.decisionId} could not be carried out:`, err);
    }
    if (done) {
      await query(
        `update legal_matter_decisions set status = 'carried_out', carried_out_at = now(), manual_steps = '{}' where decision_id = $1`,
        [d.decisionId],
      );
    }
    // Shown on the admin Audit logs page: what MYHitch Legal decided, and what is still to do.
    await recordAudit({
      actorAccountId: null,
      actorName: LEGAL.name,
      actorRole: "legal",
      action: `legal.decision.${d.action}`,
      targetType: m.matterId.startsWith("copyright:") ? "copyright_case" : "moderation_item",
      targetId: m.matterId.slice(m.matterId.indexOf(":") + 1),
      reason: `${d.reasons || "No reasons given."} ${done ? "Carried out by Nexus." : `Still to do: ${step}`}`,
      severity: "notice",
    });
  }
  const row = await find();
  if (!row) throw new Error("the stored decision could not be read back");
  return row.matter_id === m.matterId && row.action === d.action ? { data: await decisionData(row) } : { conflict: true };
}
