import * as Migrator from "effect/sql/Migrator";

import baseline from "./migrations/0001_baseline.ts";
import hiscoreChecks from "./migrations/0002_hiscore_checks.ts";
import groupSearch from "./migrations/0003_group_search.ts";

export const TABLE = "migrations";

/** The tables of the old code. A database that has them skips it: `take-over.ts`. */
export const BASELINE = "0001_baseline";

export const run = Migrator.make({})({
  table: TABLE,
  loader: Migrator.fromRecord({
    [BASELINE]: baseline,
    "0002_hiscore_checks": hiscoreChecks,
    "0003_group_search": groupSearch,
  }),
});

export const runBaseline = Migrator.make({})({
  table: TABLE,
  loader: Migrator.fromRecord({ [BASELINE]: baseline }),
});
