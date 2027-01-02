import * as PgClient from "@effect/sql-pg/PgClient";
import { type Redacted, String } from "effect";

import { types } from "./timestamp.ts";

export const options = {
  types,
  transformQueryNames: String.camelToSnake,
  transformResultNames: String.snakeToCamel,
  // The keys in our JSON columns are data.
  transformJson: false,
} satisfies PgClient.PgPoolConfig;

/** For a script or a test. On Workers there is `RequestDatabase`. */
export const layer = (
  url: Redacted.Redacted,
  pool: PgClient.PgPoolConfig = {},
) => PgClient.layer({ ...options, maxConnections: 5, ...pool, url });
