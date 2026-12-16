// Server-only. The legal documents NexBoard sent (legal_document_versions): which version
// of each is live, and its text for the public legal pages. Rules: lib/nexboard/legalRules.ts.
import "server-only";
import { query, queryOne } from "./db";
import { documentsOf, pagePath, pick, type VersionRow } from "@/lib/nexboard/legalRules";

const HEAD = `document_id, version, platform, type, title, country, language, effective_from, sha256,
  summary_of_changes, acceptance, notice_days, received_at`;

type DbVersion = Omit<VersionRow, "effective_from" | "received_at"> & { effective_from: Date; received_at: Date };

/** Every version NexBoard sent, without the text. */
export async function allVersions(): Promise<VersionRow[]> {
  const rows = await query<DbVersion>(`select ${HEAD} from legal_document_versions order by document_id, version`);
  return rows.map((r) => ({ ...r, effective_from: r.effective_from.toISOString(), received_at: r.received_at.toISOString() }));
}

/** The live versions Nexus shows. None before this table's migration is applied, so the
 * pages and sign-up keep working until then. */
export async function liveVersions(): Promise<VersionRow[]> {
  let rows: VersionRow[];
  try {
    rows = await allVersions();
  } catch (err) {
    if ((err as { code?: string }).code === "42P01") return [];
    throw err;
  }
  return documentsOf(rows)
    .map((d) => d.live)
    .filter((v): v is VersionRow => Boolean(v && pagePath(v)));
}

/** The live document of a type (or with an id), with its text; null when none is live. */
export async function liveDocument(match: { type: string } | { documentId: string }) {
  const live = (await liveVersions()).filter((v) => ("type" in match ? v.type === match.type : v.document_id === match.documentId));
  const v = pick(live);
  if (!v) return null;
  const row = await queryOne<{ body: string }>(
    `select body from legal_document_versions where document_id = $1 and version = $2`,
    [v.document_id, v.version],
  );
  return row ? { ...v, body: row.body } : null;
}
