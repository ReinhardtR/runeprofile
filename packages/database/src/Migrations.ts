import * as Migrator from "effect/sql/Migrator";

import baseline from "./migrations/0001_baseline.ts";

export const TABLE = "migrations";

export const run = Migrator.make({})({
  table: TABLE,
  loader: Migrator.fromRecord({
    "0001_baseline": baseline,
  }),
});
