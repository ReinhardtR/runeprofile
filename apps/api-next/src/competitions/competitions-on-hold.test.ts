import { assert, describe, it } from "@effect/vitest";
import { Effect, Tracer } from "effect";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";

import { insert } from "@runeprofile/database/testing";

import { PER_MINUTE_KEY } from "../hiscores/checks-per-minute.ts";
import {
  HOUR,
  advance,
  applyRoster,
  insertCompetition,
  insertCompetitor,
  insertPlanned,
  rankingOf,
  readRanking,
  runJobs,
  syncAs,
} from "../testing/competitions.ts";
import { ranked, turnChecksOn } from "../testing/hiscore-checks.ts";
import { insertClan, insertMember } from "../testing/rows.ts";
import { TestLayer, World } from "../testing/world.ts";

const turnChecksOff = Effect.map(
  World,
  ({ kv }) => void kv.delete(PER_MINUTE_KEY),
);

const timesOf = Effect.fnUntraced(function* (id: number) {
  const { status, startsAt, endsAt } = yield* readRanking(id);
  return { status, startsAt: Date.parse(startsAt), endsAt: Date.parse(endsAt) };
});

const hours = (times: number) =>
  Effect.repeat(Effect.andThen(TestClock.adjust("1 hour"), runJobs), {
    times: times - 1,
  });

/** How often the players of a competition were read for this. */
const readsDuring = Effect.fnUntraced(function* <E, R>(
  work: Effect.Effect<unknown, E, R>,
) {
  const tracer = yield* Tracer.Tracer;
  let reads = 0;
  yield* work.pipe(
    Effect.withTracer(
      Tracer.make({
        span: (options) => {
          if (options.name === "CompetitionPlayers.visibleIn") reads++;
          return tracer.span(options);
        },
      }),
    ),
  );
  return reads;
});

describe("while the checks on the hiscores are off", () => {
  it.effect("nothing starts, and it takes as long as it would have", () =>
    Effect.gen(function* () {
      yield* insertMember("Alice");
      const id = yield* insertPlanned(yield* insertClan(), { ends: 3 });
      const planned = yield* timesOf(id);
      yield* turnChecksOff;
      const isLater = (hours: number) =>
        Effect.map(timesOf(id), (times) =>
          assert.deepStrictEqual(times, {
            status: "planned",
            startsAt: planned.startsAt + hours * HOUR,
            endsAt: planned.endsAt + hours * HOUR,
          }),
        );
      yield* TestClock.adjust("59 minutes");
      yield* advance;
      yield* isLater(0);
      yield* TestClock.adjust("2 minutes");
      yield* advance;
      yield* isLater(1);
      yield* TestClock.adjust("5 hours");
      yield* advance;
      yield* isLater(6);
      assert.deepStrictEqual(yield* rankingOf(id), []);

      yield* turnChecksOn();
      yield* TestClock.adjust("1 hour");
      yield* advance;
      assert.strictEqual((yield* timesOf(id)).status, "running");
      assert.deepStrictEqual(yield* rankingOf(id), ["- Alice ?"]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("who waits for them is looked at once an hour", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* insertMember("Alice");
      const id = yield* insertCompetition(yield* insertClan(), {
        ends: -2,
        stage: "ended",
      });
      yield* insertCompetitor(id, "Alice", [[0], [100]], {
        nextCheckAt: "2026-12-31",
      });
      const anHour = Effect.repeat(
        Effect.andThen(TestClock.adjust("1 minute"), advance),
        { times: 59 },
      );
      assert.strictEqual(yield* readsDuring(anHour), 1);
      assert.strictEqual((yield* timesOf(id)).status, "provisional");
      yield* sql`update competition_players set is_excluded = true`;
      yield* anHour;
      assert.strictEqual((yield* timesOf(id)).status, "final");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("nothing moves when we only can't read whether they are", () =>
    Effect.gen(function* () {
      const { kv } = yield* World;
      const id = yield* insertPlanned(yield* insertClan());
      const planned = yield* timesOf(id);
      const read = kv.get.bind(kv);
      kv.get = () => {
        throw new Error("down");
      };
      yield* TestClock.adjust("1 hour");
      yield* advance;
      const { startsAt, endsAt } = yield* timesOf(id);
      const { startsAt: before, endsAt: end } = planned;
      assert.deepStrictEqual([startsAt, endsAt], [before, end]);
      const sql = yield* SqlClient.SqlClient;
      const stage = sql`select stage from competitions`;
      assert.deepStrictEqual(yield* stage, [{ stage: "planned" }]);
      kv.get = read;
      yield* advance;
      assert.deepStrictEqual(yield* stage, [{ stage: "running" }]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("what runs goes on, and is final once everyone is checked", () =>
    Effect.gen(function* () {
      const world = yield* World;
      const clanId = yield* insertClan();
      yield* insertMember("Alice");
      yield* insertMember("Faker");
      const id = yield* insertCompetition(clanId, { ends: 1 });
      for (const name of ["Alice", "Faker"]) {
        yield* insertCompetitor(id, name, [[1_000], [1_000]], {
          totalsSource: "plugin",
          totalsAt: "2026-12-31",
        });
      }
      yield* TestClock.adjust("30 minutes");
      yield* syncAs("Alice", 1_500);
      yield* syncAs("Faker", 900_000);
      yield* hours(48);
      assert.strictEqual((yield* timesOf(id)).status, "provisional");
      assert.deepStrictEqual(yield* rankingOf(id), [
        "1 Faker 899000",
        "2 Alice 500",
      ]);

      world.hiscoresOf.set("Alice", ranked({ Attack: 1_500 }));
      world.hiscoresOf.set("Faker", ranked({ Attack: 1_001 }));
      yield* turnChecksOn();
      yield* runJobs;
      yield* TestClock.adjust("1 minute");
      yield* runJobs;
      assert.strictEqual((yield* timesOf(id)).status, "final");
      assert.deepStrictEqual(yield* rankingOf(id), [
        "1 Alice 500",
        "2 Faker 1",
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe("two clans with one name", () => {
  const change = (columns: { readonly [column: string]: string | null }) =>
    SqlClient.SqlClient.use(
      (sql) => sql`update clans set ${sql.update(columns)} where name = 'Pax'`,
    );

  it.effect("nothing starts for the one without it, or takes its members", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const clanId = yield* insertClan(null, "Pax");
      const planned = yield* insertPlanned(clanId);
      const running = yield* insertCompetition(clanId);
      yield* change({ nameLostAt: "now" });
      yield* insertClan(null, "Pax");
      yield* insertMember("Alice", { clanName: "Pax" });
      yield* applyRoster(clanId, ["Alice"]);
      yield* TestClock.adjust("1 hour");
      yield* advance;
      const players = sql`select competition_id from competition_players`;
      assert.isEmpty(yield* players);

      yield* sql`delete from clans where name_lost_at is null`;
      yield* change({ nameLostAt: null });
      yield* TestClock.adjust("1 hour");
      yield* advance;
      assert.strictEqual((yield* timesOf(planned)).status, "running");
      assert.deepStrictEqual(yield* rankingOf(planned), ["- Alice ?"]);
      assert.strictEqual((yield* timesOf(running)).status, "running");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("one that got a new name leaves who is in its old one", () =>
    Effect.gen(function* () {
      const clanId = yield* insertClan(null, "New Pax");
      yield* insert("clan_name_changes", {
        clanId,
        oldName: "Pax",
        newName: "New Pax",
      });
      yield* insertMember("Alice", { clanName: "New Pax" });
      yield* insertMember("Bob", { clanName: "Pax" });
      yield* applyRoster(clanId, ["Alice", "Bob"]);
      const before = yield* insertPlanned(clanId);
      yield* TestClock.adjust("1 hour");
      yield* advance;
      assert.deepStrictEqual(yield* rankingOf(before), [
        "- Alice ?",
        "- Bob ?",
      ]);

      yield* insertClan(null, "Pax");
      const after = yield* insertPlanned(clanId);
      yield* TestClock.adjust("1 hour");
      yield* advance;
      assert.deepStrictEqual(yield* rankingOf(after), ["- Alice ?"]);
    }).pipe(Effect.provide(TestLayer)),
  );
});
