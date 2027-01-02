import { Effect } from "effect";
import type { SqlClient } from "effect/sql";

import { ClanClaims } from "./clans/clan-claims.ts";
import { ClanList } from "./clans/clan-list.ts";
import { ClanMemberChecks } from "./clans/clan-member-checks.ts";
import { ClanPages } from "./clans/clan-pages.ts";
import { RenamedMembers } from "./clans/renamed-members.ts";
import { CompetitionClock } from "./competitions/competition-clock.ts";
import { HiscoreChecks } from "./hiscores/hiscore-checks.ts";
import { EventLeaderboards } from "./metrics/event-leaderboards.ts";
import { Names } from "./names/names.ts";
import { Sessions } from "./sessions/sessions.ts";
import { Supporters } from "./supporters/supporters.ts";

interface Job<Services> {
  /** For the logs. */
  readonly what: string;
  readonly run: Effect.Effect<unknown, never, Services>;
}

/** By the cron in `wrangler.jsonc` that starts them. */
export type Jobs<Services = SqlClient.SqlClient> = {
  readonly [cron: string]: ReadonlyArray<Job<Services>>;
};

const planHiscoreChecks = HiscoreChecks.use(
  (hiscoreChecks) => hiscoreChecks.plan,
).pipe(
  Effect.ignoreCause({
    log: "Error",
    message: "Planning checks on the hiscores failed",
  }),
);

export const JOBS: Jobs<
  | Names
  | EventLeaderboards
  | Supporters
  | Sessions
  | HiscoreChecks
  | ClanClaims
  | ClanPages
  | ClanList
  | ClanMemberChecks
  | RenamedMembers
  | CompetitionClock
> = {
  "15 4 * * *": [
    {
      what: "Settling names that people wait for",
      run: Names.use((names) => names.sweepStaleClaims),
    },
    {
      what: "Giving clans to who waited a month",
      run: ClanClaims.use((clanClaims) => clanClaims.giveUndisputed),
    },
    {
      what: "Checking who supports us",
      run: Supporters.use((supporters) => supporters.compareWithPatreon).pipe(
        // A cron gets 15 minutes for all of it.
        Effect.timeout("10 minutes"),
        Effect.orDie,
        // Who pays decides who gets a check each day.
        Effect.ensuring(planHiscoreChecks),
      ),
    },
    {
      what: "Removing expired tokens",
      run: Sessions.use((sessions) => sessions.removeExpired),
    },
    {
      what: "Forgetting old lists of clan members",
      run: ClanMemberChecks.use((checks) => checks.forgetOld),
    },
  ],
  "0 * * * *": [
    {
      what: "Counting the event's leaderboards",
      run: EventLeaderboards.use(
        (eventLeaderboards) => eventLeaderboards.recount,
      ),
    },
    {
      what: "Counting the clans",
      run: ClanList.use((clanList) => clanList.recount),
    },
    {
      what: "Telling of clan pages that wait",
      run: ClanPages.use((clanPages) => clanPages.tellOfWaiting),
    },
  ],
  "* * * * *": [
    {
      what: "Moving competitions on",
      run: CompetitionClock.use((clock) => clock.advance),
    },
    {
      what: "Checking players on the hiscores",
      run: HiscoreChecks.use((hiscoreChecks) => hiscoreChecks.run),
    },
    {
      what: "Looking for clan members with another name",
      run: RenamedMembers.use((renamedMembers) => renamedMembers.run),
    },
  ],
};
