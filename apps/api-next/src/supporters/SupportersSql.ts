import type { SqlClient } from "effect/sql";

/** A player's `Support`, in a query on `accounts`. */
export const support = (sql: SqlClient.SqlClient) => sql`(
  select json_build_object(
    'cosmetics', cosmetics,
    'isEarlySupporter', is_early_supporter,
    'patreonTier', patreon_tier
  )
  from supporters where account_id = accounts.id
)`;
