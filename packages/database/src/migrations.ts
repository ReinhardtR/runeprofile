import * as Migrator from "effect/sql/Migrator";

import baseline from "./migrations/0001_baseline.ts";
import hiscoreChecks from "./migrations/0002_hiscore_checks.ts";

export const TABLE = "migrations";

export const run = Migrator.make({})({
  table: TABLE,
  loader: Migrator.fromRecord({
    "0001_baseline": baseline,
    "0002_hiscore_checks": hiscoreChecks,
  }),
});
