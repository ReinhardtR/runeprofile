import { assert, describe, it } from "@effect/vitest";
import { Clock, DateTime, Effect } from "effect";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";

import type { CompetitionPlan } from "@runeprofile/contract/site/competitions";
import { insert } from "@runeprofile/database/testing";
import { MAX_OPEN, TIME_PROBLEMS } from "@runeprofile/domain/competitions";

import { PER_MINUTE_KEY } from "../hiscores/checks-per-minute.ts";
import {
  HOUR,
  applyRoster,
  inHours,
  insertCompetition,
  insertCompetitor,
  rankingOf,
  syncAs,
} from "../testing/competitions.ts";
import { turnChecksOn } from "../testing/hiscore-checks.ts";
import {
  accountIdOf,
  insertClan,
  insertMember,
  insertStaff,
} from "../testing/rows.ts";
import { tagOf } from "../testing/tag-of.ts";
import { TestLayer, World } from "../testing/world.ts";
import { CompetitionEditor } from "./competition-editor.ts";
import { Competitions } from "./competitions.ts";

/** In hours from now. */
const planOf = Effect.fnUntraced(function* ({
  starts = null,
  ends = 48,
  ...plan
}: Partial<Pick<CompetitionPlan, "title" | "metrics">> & {
  readonly starts?: number | null;
  readonly ends?: number;
} = {}) {
  const now = yield* DateTime.now;
  const later = (hours: number) =>
    DateTime.addDuration(now, `${hours * HOUR} millis`);
  return {
    title: "Example",
    metrics: ["Attack"],
    ...plan,
    startsAt: starts === null ? null : later(starts),
    endsAt: later(ends),
  };
});

type Plan = Parameters<typeof planOf>[0];

const create = Effect.fnUntraced(function* (name: string, plan?: Plan) {
  const editor = yield* CompetitionEditor;
  return yield* editor.create(accountIdOf(name), yield* planOf(plan));
});
const change = Effect.fnUntraced(function* (
  name: string,
  id: number,
  plan?: Plan,
) {
  const editor = yield* CompetitionEditor;
  return yield* editor.change(accountIdOf(name), id, yield* planOf(plan));
});
const cancel = (name: string, id: number) =>
  CompetitionEditor.use((editor) => editor.remove(accountIdOf(name), id));
const setPlayer = (
  name: string,
  id: number,
  player: string,
  isRemoved: boolean,
) =>
  CompetitionEditor.use((editor) =>
    editor.setPlayer(accountIdOf(name), id, { player, isRemoved }),
  );
const removedFrom = (id: number) =>
  CompetitionEditor.use((editor) => editor.removed(id));

const isoOf = (millis: number) =>
  DateTime.formatIso(DateTime.makeUnsafe(millis));

const endOf = <A, E extends { readonly _tag: string }, R>(
  work: Effect.Effect<A, E, R>,
) =>
  Effect.match(work, {
    onSuccess: () => "made",
    onFailure: ({ _tag }) => _tag,
  });

/** Alice has the clan, Bob is staff, Carol a member, and Dave has another. */
const withClan = <A, E, R>(test: (clanId: number) => Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    yield* insertMember("Alice", { clanRank: 126 });
    yield* insertMember("Bob");
    yield* insertMember("Carol");
    yield* insertMember("Dave", { clanRank: 126, clanName: "Other" });
    const clanId = yield* insertClan("Alice");
    yield* insertStaff("Bob", clanId);
    yield* insertClan("Dave", "Other");
    yield* turnChecksOn();
    return yield* test(clanId);
  }).pipe(Effect.provide(TestLayer));

describe("who may change competitions", () => {
  it.effect("is the owner and their staff, and only in their clan", () =>
    withClan(
      Effect.fnUntraced(function* (clanId) {
        yield* create("Alice");
        const { id } = yield* create("Bob");
        const attempts = (name: string) =>
          Effect.all([
            tagOf(change(name, id)),
            tagOf(setPlayer(name, id, "Carol", true)),
            tagOf(cancel(name, id)),
          ]);
        for (const name of ["Carol", "Nobody"]) {
          assert.strictEqual(yield* tagOf(create(name)), "NotClanStaff");
          assert.deepStrictEqual(yield* attempts(name), [
            "NotClanStaff",
            "NotClanStaff",
            "NotClanStaff",
          ]);
        }
        assert.deepStrictEqual(yield* attempts("Dave"), [
          "CompetitionNotFound",
          "CompetitionNotFound",
          "CompetitionNotFound",
        ]);

        const sql = yield* SqlClient.SqlClient;
        yield* insert("bans", {
          accountId: accountIdOf("Bob"),
          username: "Bob",
          reason: "other",
        });
        assert.strictEqual(yield* tagOf(create("Bob")), "NotClanStaff");
        yield* sql`update clans set blocked_at = now() where id = ${clanId}`;
        assert.strictEqual(yield* tagOf(create("Alice")), "NotClanStaff");
        assert.strictEqual(yield* tagOf(cancel("Alice", id)), "NotClanStaff");
      }),
    ),
  );
});

describe("making a competition", () => {
  it.effect("that starts now has everyone in it right away", () =>
    withClan(
      Effect.fnUntraced(function* () {
        const made = yield* create("Bob", {
          title: "Race",
          metrics: ["Zulrah", "Vorkath"],
        });
        assert.deepInclude(made, {
          title: "Race",
          metrics: ["Vorkath", "Zulrah"],
          status: "running",
        });
        assert.deepStrictEqual(yield* rankingOf(made.id), [
          "- Alice ?",
          "- Bob ?",
          "- Carol ?",
        ]);
      }),
    ),
  );

  it.effect("for later has nobody in it yet", () =>
    withClan(
      Effect.fnUntraced(function* () {
        const made = yield* create("Alice", { starts: 1 });
        assert.strictEqual(made.status, "planned");
        assert.deepStrictEqual(yield* rankingOf(made.id), []);
      }),
    ),
  );

  it.effect("needs times that can be", () =>
    withClan(
      Effect.fnUntraced(function* () {
        const problemOf = (plan: Plan) =>
          create("Alice", plan).pipe(
            Effect.as(""),
            Effect.catchTag("InvalidCompetition", ({ message }) =>
              Effect.succeed(message),
            ),
          );
        assert.deepStrictEqual(
          [
            yield* problemOf({ starts: -1 }),
            yield* problemOf({ starts: 91 * 24, ends: 92 * 24 }),
            yield* problemOf({ ends: 0.5 }),
            yield* problemOf({ ends: 91 * 24 }),
          ],
          [
            TIME_PROBLEMS.starts_in_the_past,
            TIME_PROBLEMS.starts_too_late,
            TIME_PROBLEMS.too_short,
            TIME_PROBLEMS.too_long,
          ],
        );
      }),
    ),
  );

  it.effect("stops at three at once, also for two people together", () =>
    withClan(
      Effect.fnUntraced(function* (clanId) {
        yield* insertCompetition(clanId, { starts: -48, ends: -24 });
        yield* insertCompetition(clanId, { starts: 24 });
        const open = yield* insertCompetition(clanId);
        const results = yield* Effect.all(
          [endOf(create("Alice")), endOf(create("Bob"))],
          { concurrency: "unbounded" },
        );
        assert.sameMembers(results, ["made", "TooManyCompetitions"]);
        assert.strictEqual(MAX_OPEN, 3);
        yield* cancel("Alice", open);
        yield* create("Alice");
        assert.strictEqual(
          yield* tagOf(create("Alice")),
          "TooManyCompetitions",
        );
      }),
    ),
  );
});

it.effect("nothing starts or is planned while the checks are off", () =>
  withClan(
    Effect.fnUntraced(function* () {
      const { kv } = yield* World;
      const planned = yield* create("Alice", { starts: 2 });
      const running = yield* create("Alice");
      kv.delete(PER_MINUTE_KEY);
      for (const plan of [{}, { starts: 24 }]) {
        assert.strictEqual(
          yield* tagOf(create("Bob", plan)),
          "CompetitionsPaused",
        );
      }
      assert.strictEqual(
        yield* tagOf(change("Bob", planned.id, { starts: null })),
        "CompetitionsPaused",
      );
      assert.strictEqual(yield* tagOf(create("Carol")), "NotClanStaff");

      const moved = yield* change("Bob", planned.id, { starts: 3 });
      assert.strictEqual(moved.status, "planned");
      const renamed = yield* change("Bob", running.id, { title: "Race" });
      assert.deepInclude(renamed, { title: "Race", status: "running" });
    }),
  ),
);

describe("changing a competition", () => {
  it.effect("can be about everything before the start", () =>
    withClan(
      Effect.fnUntraced(function* () {
        const { id } = yield* create("Alice", { starts: 24 });
        const changed = yield* change("Bob", id, {
          title: "Other",
          metrics: ["Zulrah"],
          starts: 2,
          ends: 30,
        });
        const now = yield* Clock.currentTimeMillis;
        assert.deepStrictEqual(changed, {
          id,
          title: "Other",
          metrics: ["Zulrah"],
          startsAt: isoOf(now + 2 * HOUR),
          endsAt: isoOf(now + 30 * HOUR),
          status: "planned",
        });
        assert.strictEqual(
          (yield* change("Alice", id, { starts: null })).status,
          "running",
        );
      }),
    ),
  );

  it.effect("is about the title and the end once it has started", () =>
    withClan(
      Effect.fnUntraced(function* () {
        const { id, startsAt } = yield* create("Alice", { starts: 24 });
        // Nobody is in it yet: the job that does that comes each minute.
        yield* TestClock.adjust("24 hours");
        for (const plan of [{ metrics: ["Zulrah"] }, { starts: 1 }]) {
          assert.strictEqual(
            yield* tagOf(change("Alice", id, plan)),
            "CompetitionStarted",
          );
        }
        const changed = yield* change("Alice", id, { title: "New", ends: 100 });
        assert.deepInclude(changed, { title: "New", startsAt });
        assert.lengthOf(yield* rankingOf(id), 3);
      }),
    ),
  );

  it.effect("starts the checks before the end again with another end", () =>
    withClan(
      Effect.fnUntraced(function* (clanId) {
        const sql = yield* SqlClient.SqlClient;
        const id = yield* insertCompetition(clanId, {
          ends: 1,
          stage: "two_hours_left",
        });
        const stages = sql`select stage from competitions where id = ${id}`;
        yield* change("Alice", id, { ends: 1 });
        assert.deepStrictEqual(yield* stages, [{ stage: "two_hours_left" }]);
        yield* change("Alice", id, { ends: 100 });
        assert.deepStrictEqual(yield* stages, [{ stage: "running" }]);
        assert.strictEqual(
          yield* tagOf(change("Alice", id, { ends: -1 })),
          "InvalidCompetition",
        );
      }),
    ),
  );

  it.effect("stops when it's over", () =>
    withClan(
      Effect.fnUntraced(function* () {
        const { id } = yield* create("Alice", { ends: 2 });
        yield* TestClock.adjust(2 * HOUR);
        assert.strictEqual(
          yield* tagOf(change("Alice", id)),
          "CompetitionOver",
        );
      }),
    ),
  );
});

describe("cancelling a competition", () => {
  it.effect("is for good, and leaves nothing behind", () =>
    withClan(
      Effect.fnUntraced(function* () {
        const sql = yield* SqlClient.SqlClient;
        const competitions = yield* Competitions;
        const { id } = yield* create("Alice");
        const players = sql<{ readonly total: number }>`
          select count(*)::int as total from competition_players
        `;
        assert.deepStrictEqual(yield* players, [{ total: 3 }]);
        yield* cancel("Bob", id);
        assert.deepStrictEqual(yield* players, [{ total: 0 }]);
        const { open } = yield* competitions.list("The Pax", {
          direction: "next",
          limit: 10,
        });
        assert.deepStrictEqual(open, []);
        assert.strictEqual(
          yield* tagOf(cancel("Bob", id)),
          "CompetitionNotFound",
        );
      }),
    ),
  );
});

describe("taking a player out", () => {
  it.effect("can be undone", () =>
    withClan(
      Effect.fnUntraced(function* (clanId) {
        const id = yield* insertCompetition(clanId);
        yield* insertCompetitor(id, "Alice", [[1], [3]]);
        yield* insertCompetitor(id, "Carol", [[1], [9]]);
        yield* setPlayer("Bob", id, "carol", true);
        assert.deepStrictEqual(yield* rankingOf(id), ["1 Alice 2"]);
        assert.deepStrictEqual(yield* removedFrom(id), ["Carol"]);
        yield* setPlayer("Bob", id, "Carol", false);
        assert.lengthOf(yield* rankingOf(id), 2);
        assert.deepStrictEqual(yield* removedFrom(id), []);
      }),
    ),
  );

  it.effect("can be undone for who is in it by two names", () =>
    withClan(
      Effect.fnUntraced(function* (clanId) {
        const id = yield* insertCompetition(clanId);
        yield* insertCompetitor(id, "Carol", [[1_000], [1_500]]);
        yield* insertCompetitor(id, "Caroline", [[1_000], [1_500]], {
          hasProfile: false,
          isExcluded: true,
          countsFrom: yield* inHours(-1),
        });
        yield* syncAs("Carol", 1_600, { username: "Caroline" });
        assert.deepStrictEqual(yield* removedFrom(id), ["Caroline"]);
        yield* setPlayer("Bob", id, "Caroline", false);
        yield* syncAs("Carol", 1_700, { username: "Caroline" });
        assert.deepStrictEqual(yield* rankingOf(id), ["1 Caroline 700"]);
      }),
    ),
  );

  it.effect("says the same of who is hidden as of who isn't in it", () =>
    withClan(
      Effect.fnUntraced(function* (clanId) {
        const id = yield* insertCompetition(clanId);
        yield* insertMember("Shy", { clanName: null });
        yield* insertCompetitor(id, "Shy", [[1], [3]], { isExcluded: true });
        yield* applyRoster(clanId, ["Alice", "Shy"]);
        for (const name of ["Shy", "Dave", "Nobody"]) {
          assert.strictEqual(
            yield* tagOf(setPlayer("Alice", id, name, true)),
            "NotInCompetition",
          );
        }
        assert.deepStrictEqual(yield* removedFrom(id), []);
      }),
    ),
  );
});
