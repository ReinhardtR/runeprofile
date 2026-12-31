import { Effect } from "effect";
import type { SqlClient } from "effect/sql";

import { HiscoreChecks } from "./hiscores/hiscore-checks.ts";
import { EventLeaderboards } from "./metrics/event-leaderboards.ts";
import { Names } from "./names/names.ts";
import { Sessions } from "./sessions/sessions.ts";
import { Supporters } from "./supporters/supporters.ts";

export interface Job<Services> {
  /** For the logs. */
  readonly what: string;
  readonly run: Effect.Effect<unknown, never, Services>;
}

/** By the cron in `wrangler.jsonc` that starts them. */
export type Jobs<Services = SqlClient.SqlClient> = {
  readonly [cron: string]: ReadonlyArray<Job<Services>>;
};

const planHiscoreChecks = Effect.flatMap(
  HiscoreChecks,
  (hiscoreChecks) => hiscoreChecks.plan,
).pipe(
  Effect.ignoreCause({
    log: "Error",
    message: "Planning checks on the hiscores failed",
  }),
);

export const JOBS: Jobs<
  Names | EventLeaderboards | Supporters | Sessions | HiscoreChecks
> = {
  "15 4 * * *": [
    {
      what: "Settling names that people wait for",
      run: Effect.flatMap(Names, (names) => names.sweepStaleClaims),
    },
    {
      what: "Checking who supports us",
      run: Effect.flatMap(
        Supporters,
        (supporters) => supporters.compareWithPatreon,
      ).pipe(
        // A cron gets 15 minutes for all of it.
        Effect.timeout("10 minutes"),
        Effect.orDie,
        // Who pays decides who gets a check each day.
        Effect.ensuring(planHiscoreChecks),
      ),
    },
    {
      what: "Removing expired tokens",
      run: Effect.flatMap(Sessions, (sessions) => sessions.removeExpired),
    },
  ],
  "0 * * * *": [
    {
      what: "Counting the event's leaderboards",
      run: Effect.flatMap(
        EventLeaderboards,
        (eventLeaderboards) => eventLeaderboards.recount,
      ),
    },
  ],
  "* * * * *": [
    {
      what: "Checking players on the hiscores",
      run: Effect.flatMap(HiscoreChecks, (hiscoreChecks) => hiscoreChecks.run),
    },
  ],
};
