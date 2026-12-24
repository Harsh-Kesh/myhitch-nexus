// Server-only. Whether a channel may earn money: only when someone on it holds an earning
// role (see accountKind.ts). A personal account's channel posts clips, never earns.
import "server-only";
import { EARNING_ROLES } from "@/lib/accountKind";
import { queryOne } from "./db";

export async function channelCanEarn(channelId: string): Promise<boolean> {
  const row = await queryOne<{ earns: boolean }>(
    `select exists (
       select 1 from memberships m
       join account_roles r on r.account_id = m.account_id
       where m.organization_id = $1 and r.role::text = any($2::text[])
     ) as earns`,
    [channelId, [...EARNING_ROLES]],
  );
  return row?.earns === true;
}
