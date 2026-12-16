// Server-only. Real consent capture (DEC-12, FR-6.6.4) — tracks terms, privacy, and
// community guidelines acknowledgements across registration and version changes.
//
// Once NexBoard has sent a document (legalDocuments.ts), an acceptance names its exact
// document id, version and SHA-256 and where it happened. Until then the placeholder rows
// ('pending-legal-text') are recorded as before.
import "server-only";
import { query, queryOne } from "./db";
import { liveVersions } from "./legalDocuments";
import { PUBLISHER_TYPES, type VersionRow } from "@/lib/nexboard/legalRules";

export type LegalDocumentType = "terms_and_privacy" | "community_guidelines";
export type AcceptancePlace = "sign_up" | "sign_in" | "checkout" | "listing" | "submission";

export async function recordLegalAcceptance(
  accountId: string,
  ip: string | null,
  documentType: LegalDocumentType = "terms_and_privacy",
  documentVersion = "pending-legal-text",
): Promise<void> {
  await query(
    `insert into legal_acceptances (account_id, document_type, document_version, ip) values ($1, $2, $3, $4)`,
    [accountId, documentType, documentVersion, ip],
  );
}

/** Records that the account accepted these exact versions. Twice is once. */
export async function recordAcceptances(accountId: string, ip: string | null, docs: VersionRow[], place: AcceptancePlace): Promise<void> {
  for (const d of docs) {
    await query(
      `insert into legal_acceptances (account_id, document_type, document_version, ip, document_id, version, sha256, place)
       values ($1, $2, $3, $4, $5, $6, $7, $8)
       on conflict (account_id, document_id, version) where document_id is not null do nothing`,
      [accountId, d.type, String(d.version), ip, d.document_id, d.version, d.sha256, place],
    );
  }
}

/** What a new account accepts by ticking the sign-up box: every live document that asks to
 * be accepted (the creator agreement and media licensing terms only for an account that
 * publishes), and the placeholder for terms or guidelines NexBoard hasn't sent yet. */
export async function recordSignUpAcceptances(accountId: string, ip: string | null, opts: { publisher: boolean }): Promise<void> {
  const live = (await liveVersions()).filter(
    (v) => v.acceptance !== "none" && (opts.publisher || !PUBLISHER_TYPES.includes(v.type)),
  );
  await recordAcceptances(accountId, ip, live, "sign_up");
  const has = (type: string) => live.some((v) => v.type === type);
  if (!has("terms_of_use") || !has("privacy_policy")) await recordLegalAcceptance(accountId, ip, "terms_and_privacy");
  if (!has("community_guidelines")) await recordLegalAcceptance(accountId, ip, "community_guidelines");
}

/** The live community guidelines NexBoard sent, or null while there are none. */
export async function liveGuidelines(): Promise<VersionRow | null> {
  return (await liveVersions()).find((v) => v.type === "community_guidelines") ?? null;
}

export async function hasAcceptedGuidelines(accountId: string): Promise<boolean> {
  const live = await liveGuidelines();
  const row = live
    ? await queryOne<{ id: string }>(
        `select id from legal_acceptances where account_id = $1 and document_id = $2 and version = $3 limit 1`,
        [accountId, live.document_id, live.version],
      )
    : await queryOne<{ id: string }>(
        `select id from legal_acceptances where account_id = $1 and document_type = 'community_guidelines' limit 1`,
        [accountId],
      );
  return Boolean(row);
}

export async function getLegalAcceptances(accountId: string): Promise<Array<{ documentType: string; documentVersion: string; acceptedAt: string }>> {
  const rows = await query<{ document_type: string; document_version: string; accepted_at: string }>(
    `select document_type, document_version, accepted_at from legal_acceptances where account_id = $1 order by accepted_at desc`,
    [accountId],
  );
  return rows.map((r) => ({
    documentType: r.document_type,
    documentVersion: r.document_version,
    acceptedAt: r.accepted_at,
  }));
}
