import { assert, describe, it } from "@effect/vitest";
import { Clock, DateTime, Duration, Effect, Layer } from "effect";
import { SqlClient } from "effect/sql";
import { TestClock, TestConsole } from "effect/testing";

import { Postgres } from "@runeprofile/database/testing";

import { Kv } from "../platform/kv.ts";
import { asRequest, memoryKv } from "../testing/request.ts";
import { insertActivity, insertMember, uuid } from "../testing/rows.ts";
import { ClanMoments } from "./clan-moments.ts";

const TWISTED_BOW = 20997;
const RANGER_BOOTS = 2577;
const BEAVER = 13322;

/** A clan with Alice and Bob, and someone who left it. */
const setUp = Effect.gen(function* () {
  yield* TestClock.setTime(Date.UTC(2026, 11, 26, 12));
  yield* insertMember("Alice");
  yield* insertMember("Bob", { clanRank: 5 });
  yield* insertMember("Left", { clanName: "Other" });

  let ids = 0;
  /** `ago` is negative for something that is still to come. */
  const add = Effect.fnUntraced(function* (
    by: string,
    activity: { readonly type: string; readonly data: object },
    ago: Duration.Input = "1 day",
  ) {
    const id = uuid(++ids);
    const now = yield* Clock.currentTimeMillis;
    const at = DateTime.formatIso(
      DateTime.makeUnsafe(now - Duration.toMillis(ago)),
    );
    yield* insertActivity({ id, by, at, ...activity });
    return id;
  });

  const drop = (value: number, itemId = TWISTED_BOW) => ({
    type: "valuable_drop",
    data: { itemId, value },
  });

  const read = Effect.gen(function* () {
    const clanMoments = yield* ClanMoments;
    const { answer, logged } = yield* asRequest(clanMoments.get("The Pax"));
    return {
      moments: answer,
      winners: answer.map(({ kind, member }) => `${kind}: ${member.username}`),
      cache: logged["cache_status"],
    };
  });

  return { add, drop, read };
});

const withClanMoments = <A, E>(
  test: Effect.Effect<A, E, ClanMoments | SqlClient.SqlClient>,
  { namespace } = memoryKv(),
) =>
  Effect.provide(
    test,
    ClanMoments.layer.pipe(
      Layer.provide(Kv.layer(namespace)),
      Layer.provideMerge(Postgres.layer),
    ),
  );

describe("the winners", () => {
  it.effect("can win more than once, with what they did this week", () =>
    withClanMoments(
      Effect.gen(function* () {
        const { add, drop, read } = yield* setUp;
        yield* add("Alice", drop(900));
        yield* add("Alice", drop(300, RANGER_BOOTS));
        yield* add("Bob", drop(5_000), "8 days");
        yield* add("Bob", {
          type: "new_item_obtained",
          data: { itemId: BEAVER },
        });

        const { moments, winners, cache } = yield* read;
        assert.strictEqual(cache, "miss");
        assert.deepStrictEqual(winners, [
          "biggest_drop: Alice",
          "rarest_drop: Alice",
          "most_money: Alice",
          "new_pet: Bob",
          "most_log_slots: Bob",
        ]);
        assert.deepInclude(moments[0], { value: 900, itemName: "Twisted bow" });
        assert.deepInclude(moments[2], {
          value: 1200,
          dropCount: 2,
          drops: [
            { itemId: TWISTED_BOW, itemName: "Twisted bow", value: 900 },
            { itemId: RANGER_BOOTS, itemName: "Ranger boots", value: 300 },
          ],
        });
        assert.deepInclude(moments[4], { value: 1, itemIds: [BEAVER] });
      }),
    ),
  );

  it.effect("are still in the clan", () =>
    withClanMoments(
      Effect.gen(function* () {
        const { add, drop, read } = yield* setUp;
        yield* add("Alice", drop(100));
        yield* add("Left", drop(900));
        assert.include((yield* read).winners, "biggest_drop: Alice");
      }),
    ),
  );

  it.effect("don't win with levels and XP", () =>
    withClanMoments(
      Effect.gen(function* () {
        const { add, read } = yield* setUp;
        const data = { name: "Attack" };
        yield* add("Alice", { type: "level_up", data: { ...data, level: 99 } });
        yield* add("Alice", {
          type: "xp_milestone",
          data: { ...data, xp: 1e8 },
        });
        assert.deepStrictEqual((yield* read).moments, []);
      }),
    ),
  );
});

describe("the cache", () => {
  it.effect("answers first, and reads only what is new after that", () => {
    const kv = memoryKv();
    return withClanMoments(
      Effect.gen(function* () {
        const { add, drop, read } = yield* setUp;
        yield* add("Alice", drop(100));
        yield* read;
        yield* add("Bob", drop(200), "-8 minutes");

        yield* TestClock.adjust("9 minutes");
        const soon = yield* read;
        assert.strictEqual(soon.cache, "fresh");
        assert.include(soon.winners, "biggest_drop: Alice");

        yield* TestClock.adjust("11 minutes");
        const later = yield* read;
        assert.strictEqual(later.cache, "stale");
        assert.include(later.winners, "biggest_drop: Alice");

        yield* TestClock.adjust("1 minute");
        const refreshed = yield* read;
        assert.strictEqual(refreshed.cache, "fresh");
        assert.include(refreshed.winners, "biggest_drop: Bob");

        // Alice's older drop is still known, and nothing is counted twice.
        const week = JSON.parse(kv.saved.get("clan-week:v1:the pax") ?? "");
        assert.lengthOf(week.events, 2);
      }),
      kv,
    );
  });

  it.effect(
    "waits for new moments when the old ones are over an hour old",
    () =>
      withClanMoments(
        Effect.gen(function* () {
          const { add, drop, read } = yield* setUp;
          yield* add("Alice", drop(900), Duration.minutes(7 * 24 * 60 - 1));
          yield* add("Bob", drop(100));
          assert.include((yield* read).winners, "biggest_drop: Alice");

          yield* TestClock.adjust("2 hours");
          const later = yield* read;
          assert.strictEqual(later.cache, "miss");
          assert.include(later.winners, "biggest_drop: Bob");
        }),
      ),
  );

  it.effect("notices a deleted activity after a day", () =>
    withClanMoments(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const { add, drop, read } = yield* setUp;
        const deleted = yield* add("Alice", drop(900), 0);
        yield* add("Bob", drop(100), 0);
        yield* read;
        yield* sql`delete from activities where id = ${deleted}`;

        yield* TestClock.adjust("1 day");
        assert.include((yield* read).winners, "biggest_drop: Bob");
      }),
    ),
  );

  it.effect("doesn't keep names that aren't a clan", () => {
    const kv = memoryKv();
    return withClanMoments(
      Effect.gen(function* () {
        const { read } = yield* setUp;
        const clanMoments = yield* ClanMoments;
        yield* asRequest(clanMoments.get("Made up"));
        assert.strictEqual(kv.saved.size, 0);
        yield* read;
        assert.strictEqual(kv.saved.size, 2);
      }),
      kv,
    );
  });

  it.effect.each([{ isFull: true }, { isDown: true }])(
    "isn't needed for an answer: %o",
    (problem) =>
      withClanMoments(
        Effect.gen(function* () {
          const { add, drop, read } = yield* setUp;
          yield* add("Alice", drop(100));
          assert.include((yield* read).winners, "biggest_drop: Alice");
          const [line] = yield* TestConsole.errorLines;
          assert.propertyVal(
            line,
            "message",
            problem.isFull
              ? "Caching clan moments failed"
              : "Reading from KV failed",
          );
        }),
        memoryKv(problem),
      ),
  );
});
