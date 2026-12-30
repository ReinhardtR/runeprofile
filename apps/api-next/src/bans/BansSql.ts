import type { SqlClient } from "effect/sql";

/** For a query on `accounts` that a banned player's data must stay out of. */
export const isNotBanned = (sql: SqlClient.SqlClient) =>
  sql`not exists (select from bans where bans.account_id = accounts.id)`;
