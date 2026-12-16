// GET /api/nexboard/counts?from=&to= (counts_v1): accounts opened on Nexus per Sydney day,
// country and measure. Counts only, never an account. Read only.
//
// Every sign-up opens an account; every one except an app viewer's also opens a channel
// (organizations + an owner membership), because a viewer gets a creator-type channel for
// short clips. So each sign-up is counted once, by the roles the account holds now:
//   end_users          accounts (created_at, country) with no channel role
//                      (creator, business, advertiser, producer, education, organisation).
//   business_accounts  channels (created_at, country) owned by an account with a channel
//                      role, or of any type other than creator. A viewer's clip channel is
//                      not a business account.
// Country: the sign-up country (a channel's, else its owner's); without one, AU if the
// account gave an ABN or a +61 contact mobile on a channel it owns (countryOf); else unknown.
// Left out: test and staff emails (TEST_OR_STAFF_EMAIL), staff roles (moderator,
// finance-admin, super-admin), and channels with no owner (the seeded demo catalogue).
// Closed accounts (status 'closed'; the app never deletes one) still count on the day they opened.
import { answer, nexboardCall, refuse } from "@/lib/server/nexboard";
import { query } from "@/lib/server/db";
import { countsData, MEASURES, parseRange, TEST_OR_STAFF_EMAIL, type Measure } from "@/lib/nexboard/countRules";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return nexboardCall(request, "GET counts", async () => {
    const range = parseRange(new URL(request.url).searchParams);
    if ("error" in range) return refuse(400, range.error);
    const rows = await query<{
      day: string; measure: Measure; country: string | null; accountCountry: string | null; abns: string[]; phones: string[]; n: number;
    }>(
      `with people as (
         select a.id, a.created_at, a.country,
                exists (select 1 from account_roles r where r.account_id = a.id
                        and r.role in ('creator', 'business', 'advertiser', 'producer', 'education', 'organisation')) as publisher,
                array(select v.abn from memberships m join organization_verification v on v.organization_id = m.organization_id
                      where m.account_id = a.id and m.org_role = 'owner' and v.abn is not null) as abns,
                array(select v.contact_mobile from memberships m join organization_verification v on v.organization_id = m.organization_id
                      where m.account_id = a.id and m.org_role = 'owner' and v.contact_mobile is not null) as phones
         from accounts a
         where a.email !~* $3
           and not exists (select 1 from account_roles r where r.account_id = a.id
                           and r.role in ('moderator', 'finance-admin', 'super-admin'))
       ),
       opened as (
         select 'end_users' as measure, created_at, country, null::text as account_country, abns, phones
         from people where not publisher
         union all
         select 'business_accounts', o.created_at, o.country, p.country, p.abns, p.phones
         from organizations o
         cross join lateral (
           select p.* from memberships m join people p on p.id = m.account_id
           where m.organization_id = o.id and m.org_role = 'owner' and (o.type <> 'creator' or p.publisher)
           order by m.created_at limit 1
         ) p
       )
       select to_char((created_at at time zone 'Australia/Sydney')::date, 'YYYY-MM-DD') as day, measure, country,
              account_country as "accountCountry", abns, phones, count(*)::int as n
       from opened
       where (created_at at time zone 'Australia/Sydney')::date between $1::date and $2::date
       group by 1, 2, 3, 4, 5, 6`,
      [range.from, range.to, TEST_OR_STAFF_EMAIL],
    );
    return answer("counts_v1", countsData(rows), { measures: MEASURES }, { range });
  });
}
