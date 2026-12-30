import { assert, describe, it } from "@effect/vitest";
import { Duration, Effect } from "effect";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";

import { insert } from "@runeprofile/database/testing";

import { asRequest } from "../testing/request.ts";
import { ME, TestLayer, World, sync } from "../testing/world.ts";
import { BossRecords } from "./boss-records.ts";

const onOwnDatabase = Effect.provide(TestLayer);

const report = Effect.fnUntraced(function* (
  killCounts: { readonly [boss: string]: number },
  personalBests: { readonly [boss: string]: number } = {},
) {
  const bossRecords = yield* BossRecords;
  yield* asRequest(bossRecords.report(ME, { killCounts, personalBests }));
});

const saved = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const [row] = yield* sql<{
    readonly killCounts: object;
    readonly personalBests: object;
    readonly updatedAt: string;
  }>`
    select kill_counts, personal_bests, updated_at::text from boss_records
  `;
  return row;
});

const milestones = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ readonly data: { boss: string; kc: number } }>`
    select data from activities where type = 'kc_milestone' order by created_at
  `;
  return rows.map(({ data }) => `${data.boss} ${data.kc}`);
});

describe("records on their own", () => {
  const add = insert("accounts", {
    id: ME,
    username: "Me",
    accountType: 0,
    clanName: "My Clan",
  });

  it.effect("are added to what we had", () =>
    Effect.gen(function* () {
      yield* add;
      yield* report({ zulrah: 10, vorkath: 3 }, { zulrah: 61.2 });
      yield* report({ zulrah: 11, nex: 1 });
      assert.deepInclude(yield* saved, {
        killCounts: { zulrah: 11, vorkath: 3, nex: 1 },
        personalBests: { zulrah: 61.2 },
      });
    }).pipe(onOwnDatabase),
  );

  it.effect("aren't saved when they are no news", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* add;
      yield* report({});
      assert.isUndefined(yield* saved);

      yield* report({ zulrah: 10, nex: 2 });
      yield* sql`update boss_records set updated_at = '2000-01-01'`;
      yield* report({ zulrah: 10 });
      assert.strictEqual((yield* saved)?.updatedAt, "2000-01-01 00:00:00");
      yield* report({ zulrah: 12 });
      assert.notStrictEqual((yield* saved)?.updatedAt, "2000-01-01 00:00:00");
    }).pipe(onOwnDatabase),
  );

  it.effect("tell of a milestone once, also when sent twice at once", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const { posted } = yield* World;
      yield* add;
      yield* report({ zulrah: 499 });
      yield* Effect.all([report({ zulrah: 500 }), report({ zulrah: 501 })], {
        concurrency: "unbounded",
      });
      assert.deepStrictEqual(yield* milestones, ["Zulrah 500"]);
      assert.strictEqual(posted.length, 1);
      assert.strictEqual(posted[0]?.clanName, "My Clan");
      assert.deepStrictEqual(
        yield* sql`select clan_name from clan_activities`,
        [{ clanName: "my clan" }],
      );
    }).pipe(onOwnDatabase),
  );

  it.effect("are only for who has a profile", () =>
    Effect.gen(function* () {
      const refused = yield* Effect.flip(report({ zulrah: 1 }));
      assert.strictEqual(refused._tag, "AccountNotFound");
    }).pipe(onOwnDatabase),
  );
});

describe("the hiscores", () => {
  /** A sync with a plugin that doesn't count, while they have this many. */
  const syncWith = Effect.fnUntraced(function* (
    kills: number,
    { xp = 1_000_000, killCounts = {} as object } = {},
  ) {
    const world = yield* World;
    world.hiscores = { skills: { Attack: xp }, kills: { Zulrah: kills } };
    yield* sync({ killCounts });
  });

  it.effect("tell of a milestone since the last sync", () =>
    Effect.gen(function* () {
      const { posted } = yield* World;
      yield* syncWith(450);
      assert.deepStrictEqual(yield* milestones, []);
      yield* syncWith(505);
      yield* syncWith(506);
      assert.deepStrictEqual(yield* milestones, ["Zulrah 500"]);
      assert.strictEqual(posted.length, 1);
    }).pipe(onOwnDatabase),
  );

  it.effect("share their counts with the plugin", () =>
    Effect.gen(function* () {
      yield* syncWith(450);
      yield* syncWith(510);
      // A bad reading, then the right one again.
      yield* syncWith(20);
      yield* syncWith(512);
      yield* sync({ killCounts: { zulrah: 513 } });
      yield* sync({ killCounts: { zulrah: 1_000 } });
      assert.deepStrictEqual(yield* milestones, ["Zulrah 500", "Zulrah 1000"]);
      assert.deepInclude(yield* saved, { killCounts: { zulrah: 1_000 } });
    }).pipe(onOwnDatabase),
  );

  it.effect("aren't asked about a player whose plugin counts", () =>
    Effect.gen(function* () {
      const { asked } = yield* World;
      yield* syncWith(5, { killCounts: { zulrah: 5 } });
      yield* syncWith(5);
      assert.deepStrictEqual(asked, []);
    }).pipe(onOwnDatabase),
  );

  it.effect("are, when it only sends what the game counts itself", () =>
    Effect.gen(function* () {
      const { asked } = yield* World;
      yield* syncWith(5, {
        killCounts: { "guardians of the rift": 413, "tormented demon": 2073 },
      });
      yield* syncWith(5, { killCounts: { "canifis rooftop": 50 } });
      assert.strictEqual(asked.length, 2);
    }).pipe(onOwnDatabase),
  );

  it.effect("say nothing when the name is someone else's", () =>
    Effect.gen(function* () {
      yield* syncWith(450);
      yield* syncWith(505, { xp: 5_000_000 });
      assert.deepStrictEqual(yield* milestones, []);
    }).pipe(onOwnDatabase),
  );

  it.effect("aren't asked again for a while about a name they don't have", () =>
    Effect.gen(function* () {
      const { asked } = yield* World;
      yield* sync({ killCounts: {} });
      yield* sync({ killCounts: {} });
      assert.strictEqual(asked.length, 1);
    }).pipe(onOwnDatabase),
  );

  it.effect("are asked twice when they are down, and then after a while", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* syncWith(450);
      world.asked.length = 0;
      world.hiscores = "down";
      yield* Effect.raceFirst(
        Effect.andThen(sync({ killCounts: {} }), sync({ killCounts: {} })),
        // Time that passes by itself, for the pause between the two.
        TestClock.adjust("1 second").pipe(
          Effect.andThen(TestClock.withLive(Effect.sleep(Duration.millis(5)))),
          Effect.forever,
        ),
      );
      assert.strictEqual(world.asked.length, 2);

      // Nothing was lost.
      world.kv.clear();
      yield* syncWith(505);
      assert.deepStrictEqual(yield* milestones, ["Zulrah 500"]);
    }).pipe(onOwnDatabase),
  );
});
