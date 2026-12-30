import type { Effect } from "effect";
import type { SqlClient } from "effect/sql";

export interface Job {
  /** For the logs. */
  readonly what: string;
  readonly run: Effect.Effect<unknown, never, SqlClient.SqlClient>;
}

/** By the cron in `wrangler.jsonc` that starts them. */
export type Jobs = { readonly [cron: string]: ReadonlyArray<Job> };

export const JOBS: Jobs = {
  "15 4 * * *": [],
  "0 * * * *": [],
  "* * * * *": [],
};
