// Server-only. Emails existing accounts the notice of a changed legal document (legal_document_v1
// noticeDays, summaryOfChanges), once per address per version, recorded in legal_notices
// (supabase/migrations/20261217090000_legal_notices.sql). Run by POST /api/nexboard/legal/notices/run,
// which a scheduled job calls. Rules: runNotices in lib/nexboard/legalRules.ts.
import "server-only";
import { query } from "./db";
import { emailConfigured, sendEmail } from "./email";
import { allVersions } from "./legalDocuments";
import { pageUrl } from "./nexboardLegal";
import { NOTICE_MAX_ATTEMPTS, runNotices, type NoticeAccount, type NoticeMail, type NoticeStore, type Recipient, type SendNotice, type VersionRow } from "@/lib/nexboard/legalRules";

/**
 * The one place a notice email is sent. With no RESEND_API_KEY this is null and nothing is sent
 * or recorded: the run reports how many accounts are waiting, and every one of them is still
 * emailed once the key is set.
 */
export const sendNoticeEmail: SendNotice | null = emailConfigured()
  ? async (to, mail) => ({ sent: await sendEmail(to, mail) })
  : null;

const key = (v: VersionRow) => [v.document_id, v.version];

const store: NoticeStore = {
  async dueVersions() {
    return (await allVersions()).filter((v) => v.notice_days > 0 && v.summary_of_changes);
  },
  async accounts() {
    const rows = await query<{ id: string; email: string; status: string; created_at: Date; publisher: boolean }>(
      `select a.id, a.email, a.status, a.created_at,
         exists (select 1 from account_roles r where r.account_id = a.id and r.role <> 'viewer') as publisher
       from accounts a order by a.created_at, a.id`,
    );
    return rows.map((r): NoticeAccount => ({ ...r, created_at: r.created_at.toISOString() }));
  },
  async noticed(v) {
    return (await query<{ email: string }>(`select email from legal_notices where document_id = $1 and version = $2`, key(v))).map((r) => r.email);
  },
  async retry(v, limit) {
    const rows = await query<{ email: string; account_id: string }>(
      `update legal_notices set status = 'sending', attempts = attempts + 1, updated_at = now()
       where document_id = $1 and version = $2 and email in (
         select email from legal_notices where document_id = $1 and version = $2 and status = 'failed' and attempts < $3 limit $4)
       returning email, account_id`,
      [...key(v), NOTICE_MAX_ATTEMPTS, limit],
    );
    return rows.map((r): Recipient => ({ email: r.email, accountId: r.account_id }));
  },
  async claim(v, r) {
    const rows = await query(
      `insert into legal_notices (document_id, version, email, account_id, status) values ($1, $2, $3, $4, 'sending')
       on conflict do nothing returning email`,
      [...key(v), r.email, r.accountId],
    );
    return rows.length > 0;
  },
  async mark(v, email, sent) {
    await query(
      `update legal_notices set status = $4, sent_at = case when $4 = 'sent' then now() end, updated_at = now()
       where document_id = $1 and version = $2 and email = $3`,
      [...key(v), email, sent ? "sent" : "failed"],
    );
  },
};

export async function sendLegalNotices() {
  const out = await runNotices(store, sendNoticeEmail, pageUrl);
  if (out.waiting) console.warn(`[legal-notices] no email provider: ${out.waiting} notice(s) waiting, none sent`);
  if (out.late) console.warn(`[legal-notices] ${out.late} notice(s) sent later than noticeDays before they apply`);
  return out;
}

export type { NoticeMail };
