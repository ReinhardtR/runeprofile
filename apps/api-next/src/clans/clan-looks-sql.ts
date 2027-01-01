import type { SqlClient } from "effect/sql";

import { isNotBanned } from "../bans/bans-sql.ts";

/**
 * The pages of clans, whether they show or not. One is covered for as long as
 * whoever pays for it is in the clan and supports us. They need no role in it.
 */
export const looks = (sql: SqlClient.SqlClient) => sql`(
  select
    clan_looks.*,
    clans.name as clan_name,
    clans.blocked_at is not null as is_clan_blocked,
    username as sponsor,
    coalesce(
      lower(accounts.clan_name) = lower(clans.name)
        and ${isNotBanned(sql)}
        and (
          has_free_clan_perks
          or (
            patreon_tier = 'clan'
            and supporters.patreon_user_id = clan_looks.patreon_user_id
          )
        ),
      false
    ) as is_covered
  from clan_looks
  join clans on clans.id = clan_id
  left join accounts on accounts.id = sponsor_id
  left join supporters on supporters.account_id = sponsor_id
)`;
