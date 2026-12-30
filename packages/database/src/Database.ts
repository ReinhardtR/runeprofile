import * as PgClient from "@effect/sql-pg/PgClient";
import { type Redacted, String } from "effect";

import { types } from "./Timestamp.ts";

const options = {
  types,
  transformQueryNames: String.camelToSnake,
  transformResultNames: String.snakeToCamel,
  // The keys in our JSON columns are data.
  transformJson: false,
} satisfies PgClient.PgPoolConfig;

/** On Workers a connection belongs to one request, so build this for each. */
export const layer = (
  url: Redacted.Redacted,
  pool: PgClient.PgPoolConfig = {},
) => PgClient.layer({ ...options, maxConnections: 5, ...pool, url });
