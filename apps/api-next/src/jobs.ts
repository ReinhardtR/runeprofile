import { Effect } from "effect";
import type { SqlClient } from "effect/sql";

import { Names } from "./names/names.ts";

export interface Job<Services> {
  /** For the logs. */
  readonly what: string;
  readonly run: Effect.Effect<unknown, never, Services>;
}

/** By the cron in `wrangler.jsonc` that starts them. */
export type Jobs<Services = SqlClient.SqlClient> = {
  readonly [cron: string]: ReadonlyArray<Job<Services>>;
};

export const JOBS: Jobs<Names> = {
  "15 4 * * *": [
    {
      what: "Settling names that people wait for",
      run: Effect.flatMap(Names, (names) => names.sweepStaleClaims),
    },
  ],
  "0 * * * *": [],
  "* * * * *": [],
};
