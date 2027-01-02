import type { SqlClient, Statement } from "effect/sql";

/**
 * `updated_at` is when someone last sent their XP. Everything that sets it for
 * another reason starts with this, which keeps what it was.
 */
export const keepXpKnownAt = (
  sql: SqlClient.SqlClient,
  who: Statement.Fragment,
) => sql`
  with kept as (
    insert into hiscore_checks (account_id, xp_known_at)
    select id, updated_at from accounts where ${who}
    on conflict (account_id) do update set
      xp_known_at = coalesce(hiscore_checks.xp_known_at, excluded.xp_known_at)
  )
`;
