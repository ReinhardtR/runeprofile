import { Effect } from "effect";
import type { SqlClient } from "effect/sql";

import { EventLeaderboards } from "./metrics/event-leaderboards.ts";

export interface Job {
  /** For the logs. */
  readonly what: string;
  readonly run: Effect.Effect<
    unknown,
    never,
    SqlClient.SqlClient | EventLeaderboards
  >;
}

/** By the cron in `wrangler.jsonc` that starts them. */
export type Jobs = { readonly [cron: string]: ReadonlyArray<Job> };

export const JOBS: Jobs = {
  "15 4 * * *": [],
  "0 * * * *": [
    {
      what: "Counting the event's leaderboards",
      run: Effect.flatMap(EventLeaderboards, (boards) => boards.count),
    },
  ],
  "* * * * *": [],
};
