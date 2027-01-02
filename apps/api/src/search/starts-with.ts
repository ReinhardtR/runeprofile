import type { SqlClient, Statement } from "effect/sql";

const escapeLike = (text: string) => text.replace(/[\\%_]/g, "\\$&");

/**
 * Whether a name starts with what was typed. Only an index with
 * `text_pattern_ops` finds these, and only `order by ... using ~<~` uses it.
 */
export const startsWith = (
  sql: SqlClient.SqlClient,
  name: Statement.Fragment,
  start: string,
) => sql`lower(${name}) like ${`${escapeLike(start.toLowerCase())}%`}`;
