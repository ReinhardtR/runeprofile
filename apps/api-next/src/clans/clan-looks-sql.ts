import type { SqlClient } from "effect/sql";

import { isNotBanned } from "../bans/bans-sql.ts";
import { isCalled } from "./clan-access-sql.ts";

/**
 * The pages of clans, whether they show or not, and the changes that wait for
 * us next to one that shows. One is covered for as long as whoever pays for it
 * is in the clan and supports us. They need no role in it.
 */
export const looks = (sql: SqlClient.SqlClient) => sql`(
  select
    clan_looks.*,
    status = 'pending' and exists (
      select from clan_looks as shown
      where shown.clan_id = clans.id and shown.status <> 'pending'
    ) as is_change,
    sponsor_id,
    clan_sponsors.patreon_user_id,
    clans.name as clan_name,
    claimed_at,
    clans.name_lost_at is not null as is_nameless,
    clans.blocked_at is not null as is_clan_blocked,
    username as sponsor,
    coalesce(
      ${isCalled(sql, sql`accounts.clan_name`)}
        and ${isNotBanned(sql)}
        and (
          has_free_clan_perks
          or (
            patreon_tier = 'clan'
            and supporters.patreon_user_id = clan_sponsors.patreon_user_id
          )
        ),
      false
    ) as is_covered
  from clan_looks
  join clans on clans.id = clan_looks.clan_id
  left join clan_sponsors on clan_sponsors.clan_id = clans.id
  left join accounts on accounts.id = sponsor_id
  left join supporters on supporters.account_id = sponsor_id
)`;
