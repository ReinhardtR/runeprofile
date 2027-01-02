import { assert, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { TestClock } from "effect/testing";

import { ClanClaims } from "./clans/clan-claims.ts";
import { ClanList } from "./clans/clan-list.ts";
import { ClanMemberChecks } from "./clans/clan-member-checks.ts";
import { ClanPages } from "./clans/clan-pages.ts";
import { RenamedMembers } from "./clans/renamed-members.ts";
import { CompetitionClock } from "./competitions/competition-clock.ts";
import { HiscoreChecks } from "./hiscores/hiscore-checks.ts";
import { JOBS } from "./jobs.ts";
import { EventLeaderboards } from "./metrics/event-leaderboards.ts";
import { Names } from "./names/names.ts";
import { Sessions } from "./sessions/sessions.ts";
import { Supporters } from "./supporters/supporters.ts";

it.effect("plans the checks of the day when Patreon never answers", () =>
  Effect.gen(function* () {
    let isPlanned = false;
    const job = JOBS["15 4 * * *"]?.find(
      ({ what }) => what === "Checking who supports us",
    );
    assert.isDefined(job);
    const services = Layer.mergeAll(
      Layer.mock(Names, {}),
      Layer.mock(Sessions, {}),
      Layer.mock(EventLeaderboards, {}),
      Layer.mock(ClanClaims, {}),
      Layer.mock(ClanPages, {}),
      Layer.mock(ClanList, {}),
      Layer.mock(ClanMemberChecks, {}),
      Layer.mock(RenamedMembers, {}),
      Layer.mock(CompetitionClock, {}),
      Layer.mock(Supporters, { compareWithPatreon: Effect.never }),
      Layer.mock(HiscoreChecks, {
        plan: Effect.sync(() => void (isPlanned = true)),
      }),
    );
    yield* Effect.forkChild(Effect.provide(job.run, services), {
      startImmediately: true,
    });
    // All that a cron gets.
    yield* TestClock.adjust("15 minutes");
    assert.isTrue(isPlanned);
  }),
);
