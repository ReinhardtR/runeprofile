import { assert, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { SqlClient } from "effect/sql";

import { SKILL_METRICS } from "@runeprofile/runescape/history-metrics";

import { accountIdOf } from "../testing/rows.ts";
import { TestLayer, World, sync } from "../testing/world.ts";

const PLAYERS = ["One", "Two", "Three"] as const;
const [BEAVER, TWISTED_BOW, SNAKELING] = [13322, 20997, 12921];

const numbers = <Key extends string>(
  keys: ReadonlyArray<Key>,
  values: ReadonlyArray<number>,
) => Schema.Record(Schema.Literals(keys), Schema.Literals(values));

const Report = Schema.Struct({
  by: Schema.Literals(PLAYERS),
  /** Theirs, or one that others can want too. */
  username: Schema.Literals(["", "", "Shared", "Wanted"]),
  /** So many times at the same moment, like the plugin does sometimes. */
  times: Schema.Literals([1, 1, 2, 3]),
  isResync: Schema.Literals([false, false, false, true]),
  skills: numbers(
    ["Attack", "Slayer"],
    [0, 1_000, 101_333, 13_034_430, 13_034_431, 20_000_000],
  ),
  killCounts: numbers(["zulrah", "vorkath"], [1, 99, 100, 499, 500, 1_000]),
  items: numbers([`${BEAVER}`, `${TWISTED_BOW}`], [0, 1, 2]),
  itemDeltas: numbers([`${BEAVER}`, `${SNAKELING}`], [0, 1]),
});

/** Those of one round arrive at the same moment. */
const Rounds = Schema.Array(
  Schema.NonEmptyArray(Report).check(Schema.isMaxLength(4)),
).check(Schema.isMaxLength(8));

interface Saved {
  readonly by: string;
  readonly xp: ReadonlyArray<number> | null;
  readonly kills: Readonly<Record<string, number>> | null;
  readonly progress: unknown;
}

const read = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const players = yield* sql<Saved>`
    select
      accounts.id as by,
      case when xp is not null
        then array(select coalesce(one, 0) from unnest(xp) as one)
      end as xp,
      highest_kill_counts as kills,
      (
        select json_build_array(
          to_jsonb(player_skills), to_jsonb(player_items), to_jsonb(boss_records),
          (select json_agg(id order by id) from activities where account_id = accounts.id)
        )
      ) as progress
    from accounts
    left join player_skills on player_skills.account_id = accounts.id
    left join player_items on player_items.account_id = accounts.id
    left join boss_records on boss_records.account_id = accounts.id
  `;
  return new Map(players.map((player) => [player.by, player]));
});

/** Of a list or by name. */
const toMap = (numbers: object | null | undefined) =>
  new Map<string, number>(Object.entries(numbers ?? {}));

const hasDropped = (
  before: object | null,
  after: object | null | undefined,
) => {
  const now = toMap(after);
  return [...toMap(before)].some(
    ([key, value]) => (now.get(key) ?? -1) < value,
  );
};

it.effect.prop(
  "syncs in any order, also at the same moment, keep what players did",
  { rounds: Rounds },
  ({ rounds }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const { posted } = yield* World;
      const wereResynced = new Set<string>();
      const best = new Map<string, number>();

      for (const reports of rounds) {
        const before = yield* read;
        for (const { by, isResync } of reports) {
          const id = accountIdOf(by);
          if (!isResync) continue;
          wereResynced.add(id);
          yield* sql`update accounts set force_resync = true where id = ${id}`;
        }
        // Also from an earlier round, when their game was still loading.
        const waiting = yield* sql<{ readonly id: string }>`
          select id from accounts where force_resync
        `;
        const resynced = new Set(waiting.map(({ id }) => id));
        yield* Effect.forEach(
          reports.flatMap((report) => Array(report.times).fill(report)),
          ({ by, username, skills, killCounts, items, itemDeltas }) =>
            sync({
              id: accountIdOf(by),
              username: username || by,
              clan: { name: "The Pax", rank: 1, icon: 1, title: "" },
              skills,
              killCounts,
              items,
              itemDeltas,
            }),
          { concurrency: "unbounded" },
        );
        const after = yield* read;

        const synced = new Set(reports.map(({ by }) => accountIdOf(by)));
        for (const [id, { xp, kills, progress }] of before) {
          const now = after.get(id);
          if (![...synced].some((other) => other === id)) {
            assert.deepStrictEqual(now?.progress, progress, "someone else");
          }
          if (resynced.has(id)) continue;
          assert.isFalse(hasDropped(xp, now?.xp), "XP dropped");
          assert.isFalse(hasDropped(kills, now?.kills), "kills");
        }
        for (const { by, skills } of reports) {
          for (const [skill, xp] of Object.entries(skills)) {
            const key = `${accountIdOf(by)} ${SKILL_METRICS[skill]}`;
            best.set(key, Math.max(best.get(key) ?? 0, xp));
          }
        }
      }

      const last = yield* read;
      for (const [key, xp] of best) {
        const [id = "", place] = key.split(" ");
        if (wereResynced.has(id)) continue;
        assert.strictEqual(
          Math.max(last.get(id)?.xp?.[Number(place) - 1] ?? 0, 0),
          xp,
          "the most XP they had",
        );
      }

      const news = yield* sql<{
        readonly by: string;
        readonly type: string;
        readonly data: object;
      }>`
        select account_id as by, type, data from activities
        join clan_activities on activity_id = id
      `;
      const describe = (by: string, type: string, data: object) =>
        `${by} ${type} ${JSON.stringify(data)}`;
      const saved = news.map(({ by, type, data }) => describe(by, type, data));
      assert.deepStrictEqual(
        posted
          .flatMap(({ accountId, activities }) =>
            activities.map(({ type, data }) => describe(accountId, type, data)),
          )
          .toSorted(),
        saved.toSorted(),
        "posted once",
      );
      // After a resync they can do it again.
      const once = news
        .filter(({ by }) => !wereResynced.has(by))
        .map(({ by, type, data }) => describe(by, type, data));
      assert.deepStrictEqual(
        once.filter((activity, i) => once.indexOf(activity) !== i),
        [],
        "saved once",
      );
    }).pipe(Effect.provide(TestLayer)),
  { arbitrary: { runs: 40 }, timeout: 240_000 },
);
