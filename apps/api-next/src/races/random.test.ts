// oxlint-disable
import { assert, describe, it } from "@effect/vitest";
import { Cause, Effect, Exit } from "effect";
import { SqlClient, SqlError } from "effect/sql";
import { TestClock } from "effect/testing";

import { SKILL_METRICS } from "@runeprofile/runescape/history-metrics";
import { isPlaceholderUsername } from "@runeprofile/runescape/usernames";

import { Bans } from "../bans/bans.ts";
import { BossRecords } from "../boss-records/boss-records.ts";
import { ModelFiles } from "../models/model-files.ts";
import { Names } from "../names/names.ts";
import { Players } from "../players/players.ts";
import { RaceLayer, outside, syncOf } from "../testing/races.ts";
import { asRequest } from "../testing/request.ts";
import { accountIdOf } from "../testing/rows.ts";

/**
 * Players do things in a random order, at the same time, against what should be
 * true of them. Only with RUNS, for example:
 *
 * RUNS=60 OPT=names,swaps,ban vitest run src/races/random.test.ts
 *
 * OPT: tasks, names, swaps, files, filecheck, days, crash, flaky, ban, delete
 * and stale. FIRST is the seed of the first run, to repeat one.
 */
const RUNS = Number(process.env["RUNS"] ?? 0);
const FIRST = Number(process.env["FIRST"] ?? 1);
const ROUNDS = Number(process.env["ROUNDS"] ?? 10);
const OPT = new Set((process.env["OPT"] ?? "").split(","));
const live = TestClock.withLive;

/** mulberry32 */
const diceOf = (seed: number) => {
  let a = seed * 7919;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const upTo = (n: number) => Math.floor(next() * n);
  return {
    next,
    upTo,
    chance: (p: number) => next() < p,
    pick: <A>(list: ReadonlyArray<A>): A => list[upTo(list.length)] as A,
  };
};

interface Truth {
  readonly id: ReturnType<typeof accountIdOf>;
  readonly tag: string;
  name: string;
  attack: number;
  slayer: number;
  zulrah: number;
  tasks: number;
  quest: number;
  items: Record<string, number>;
  clan: string;
  countsKills: boolean;
  banned: boolean;
  files: number;
  life: number;
}

const XP = [
  900_000, 950_000, 3_000_000, 6_000_000, 13_100_000, 15_100_000, 20_000_000,
  25_100_000,
];
const KC = [450, 499, 501, 999, 1_001, 2_600, 5_100, 9_000];
const ITEMS = ["20997", "11286", "4151", "13576", "12004"];

const run = Effect.fnUntraced(function* (seed: number) {
  const dice = diceOf(seed);
  const sql = yield* SqlClient.SqlClient;
  const names = yield* Names;
  const players = yield* Players;
  const bossRecords = yield* BossRecords;
  const bans = yield* Bans;
  const modelFiles = yield* ModelFiles;
  const problems = new Set<string>();
  const problem = (what: string) => void problems.add(what);

  const truths: Array<Truth> = Array.from({ length: 5 }, (_, i) => ({
    id: accountIdOf(`p${i}`),
    tag: `p${i}`,
    name: `N${i}`,
    attack: 0,
    slayer: 0,
    zulrah: 0,
    tasks: 0,
    quest: 0,
    items: {},
    clan: "The Pax",
    countsKills: i % 2 === 0,
    banned: false,
    files: 0,
    life: 0,
  }));
  const nextNames = Array.from({ length: 40 }, (_, i) => `F${i}`);

  const crashes = OPT.has("crash");
  const isFlaky = OPT.has("flaky");
  outside.staleness = () => (dice.chance(0.4) ? dice.upTo(4) : 0);
  const wait = (ms: number) =>
    new Promise<void>((done) => setTimeout(done, ms));
  outside.onKv = () =>
    Effect.promise(async () => {
      if (dice.chance(0.3)) await wait(dice.upTo(4));
      if (isFlaky && dice.chance(0.1)) throw new Error("KV is down");
    });
  outside.onFile = () =>
    Effect.promise(async () => {
      if (dice.chance(0.5)) await wait(dice.upTo(6));
      if (isFlaky && dice.chance(0.1)) throw new Error("R2 is down");
    });
  outside.hiscores = (name) => {
    const truth = truths.find(
      (one) => one.name.toLowerCase() === name.toLowerCase(),
    );
    return truth
      ? {
          skills: [
            { name: "Attack", xp: XP[truth.attack] },
            { name: "Slayer", xp: XP[truth.slayer] },
          ],
          activities: [{ name: "Zulrah", score: KC[truth.zulrah] }],
        }
      : null;
  };

  const progress = (truth: Truth) => {
    if (dice.chance(0.5))
      truth.attack = Math.min(truth.attack + 1, XP.length - 1);
    if (dice.chance(0.3))
      truth.slayer = Math.min(truth.slayer + 1, XP.length - 1);
    if (dice.chance(0.5))
      truth.zulrah = Math.min(truth.zulrah + 1, KC.length - 1);
    if (dice.chance(0.3)) truth.tasks += 1;
    if (dice.chance(0.2)) truth.quest = Math.min(truth.quest + 1, 2);
    if (dice.chance(0.4)) {
      const item = dice.pick(ITEMS);
      truth.items = { ...truth.items, [item]: (truth.items[item] ?? 0) + 1 };
    }
  };
  const QUEST_STATE = [1, 0, 2];
  const bodyOf = (truth: Truth) => ({
    id: truth.id,
    username: truth.name,
    skills: { Attack: XP[truth.attack], Slayer: XP[truth.slayer] },
    killCounts: truth.countsKills
      ? { zulrah: KC[truth.zulrah], vorkath: 1 }
      : {},
    clan: { name: truth.clan, rank: 1, icon: 1, title: "" },
    items: truth.items,
    quests: { 0: QUEST_STATE[truth.quest], 1: QUEST_STATE[truth.quest] },
    ...(OPT.has("tasks") && {
      combatAchievementVarps: { 3116: 2 ** Math.min(truth.tasks, 30) - 1 },
    }),
  });

  const jitter = () => live(Effect.sleep(dice.upTo(8)));
  const guard = <A, E, R>(what: string, work: Effect.Effect<A, E, R>) =>
    Effect.gen(function* () {
      const limit = dice.chance(0.35) ? dice.upTo(45) : 100_000;
      yield* jitter();
      const exit = yield* (
        crashes && limit < 100_000
          ? Effect.raceFirst(
              work,
              Effect.andThen(live(Effect.sleep(limit)), Effect.interrupt),
            )
          : work
      ).pipe(Effect.exit);
      if (Exit.isFailure(exit)) {
        if (Cause.hasInterrupts(exit.cause)) return;
        const text = exit.cause.reasons
          .map((reason) =>
            reason._tag === "Die" && SqlError.isSqlError(reason.defect)
              ? `${reason.defect.reason._tag} ${String((reason.defect.reason.cause as { message?: string } | undefined)?.message)} ${JSON.stringify(reason.defect.reason.cause)}`
              : Cause.pretty(Cause.fromReasons([reason])),
          )
          .join(" + ");
        if (/Banned|AccountNotFound|KV is down|R2 is down/.test(text)) return;
        problem(`${what} failed: ${text.slice(0, 700)}`);
      }
    });

  const day0 = Date.UTC(2026, 10, 27, 23, 59, 59, 900);
  let day = 0;
  const isoOf = (d: number) =>
    new Date(day0 + d * 86_400_000).toISOString().slice(0, 10);
  const hasDays = OPT.has("days");
  if (hasDays) yield* TestClock.setTime(day0);

  /** The least and the most that someone can have had when a day was over. */
  type Totals = { xp: ReadonlyArray<number>; kills: Record<string, number> };
  const least = new Map<string, Map<string, Totals>>();
  const most = new Map<string, Map<string, Totals>>();
  const snapshot = Effect.gen(function* () {
    const rows = yield* sql<{
      readonly id: string;
      readonly xp: ReadonlyArray<number> | null;
      readonly kills: Record<string, number> | null;
    }>`
      select id, xp, highest_kill_counts as kills from accounts
      left join player_skills on player_skills.account_id = id
      left join boss_records on boss_records.account_id = id`;
    return new Map(
      rows.map(({ id, xp, kills }) => [
        id,
        { xp: xp ?? [], kills: kills ?? {} },
      ]),
    );
  });
  const checkHistory = Effect.gen(function* () {
    const months = yield* sql<{
      readonly by: string;
      readonly month: string;
      readonly days: ReadonlyArray<number>;
      readonly metrics: ReadonlyArray<number>;
      readonly totals: ReadonlyArray<number>;
    }>`select account_id as by, month::text, days, metrics, totals from player_history order by month`;
    const open = new Map(
      (yield* sql<{
        readonly id: string;
        readonly day: string;
      }>`select id, totals_day::text as day from accounts`).map(
        ({ id, day }) => [id, day],
      ),
    );
    for (const { days } of months)
      if (days.some((d, i) => i > 0 && d < (days[i - 1] ?? 0)))
        problem("days out of order");
    for (const [id, days] of least) {
      for (const [date, low] of days) {
        if (date >= (open.get(id) ?? "")) continue;
        const high = most.get(id)?.get(date) ?? low;
        const month = months
          .filter((row) => row.by === id && row.month <= date)
          .at(-1);
        const isSame = month?.month.slice(0, 7) === date.slice(0, 7);
        const valueOf = (metric: number) => {
          let value = 0;
          month?.days.forEach((d, i) => {
            if (
              month.metrics[i] === metric &&
              (!isSame || d <= Number(date.slice(8)))
            )
              value = month.totals[i] ?? 0;
          });
          return value;
        };
        for (const [metric, from, to] of [
          [1, low.xp[0], high.xp[0]],
          [20, low.xp[19], high.xp[19]],
          [173, low.kills["Zulrah"], high.kills["Zulrah"]],
        ] as const) {
          const value = valueOf(metric);
          if (value < Math.max(from ?? 0, 0) || value > Math.max(to ?? 0, 0))
            problem(
              `history of ${date} metric ${metric}: ${value}, not ${from}-${to} (${id.slice(0, 2)}, now ${isoOf(day)})`,
            );
        }
      }
    }
  });

  let existed = new Set<string>();
  const check = Effect.fnUntraced(function* (when: string) {
    const twice = yield* sql<{ readonly what: string }>`
      select account_id || ' ' || type || ' ' || data::text || ' x' || count(*) as what
      from activities where type <> 'pet_obtained'
      group by account_id, type, data::text having count(*) > 1
    `;
    for (const { what } of twice) problem(`saved twice (${when}): ${what}`);
    const saved = yield* sql<{
      readonly by: string;
      readonly type: string;
      readonly data: object;
    }>`
      select account_id as by, type, data from activities`;
    const keyOf = (by: string, type: string, data: object) =>
      `${by.slice(0, 2)} ${type} ${JSON.stringify(data)}`;
    const posted = outside.posted.flatMap((news) =>
      news.activities.map(({ type, data }) =>
        keyOf(news.accountId, type, data),
      ),
    );
    const known = saved.map(({ by, type, data }) => keyOf(by, type, data));
    if (!OPT.has("delete")) {
      for (const one of posted)
        if (!known.includes(one)) problem(`posted, not saved: ${one}`);
      if (!crashes)
        for (const one of known)
          if (!posted.includes(one)) problem(`saved, not posted: ${one}`);
      posted.forEach((one, i) => {
        if (posted.indexOf(one) !== i) problem(`posted twice: ${one}`);
      });
    }
    const hidden = yield* sql<{
      readonly id: string;
      readonly username: string;
      readonly clanName: string | null;
    }>`
      select id, accounts.username, clan_name from accounts join bans on account_id = id`;
    for (const { id, username, clanName } of hidden)
      if (!isPlaceholderUsername(username) || clanName !== null)
        problem(
          `banned (${existed.has(id) ? "had a profile" : "first sync"}, ${when}), but shows as ${username} in ${clanName}`,
        );
  });

  for (let round = 0; round < ROUNDS; round++) {
    const work: Array<Effect.Effect<void, never, any>> = [];
    existed = new Set(
      (yield* sql<{ readonly id: string }>`select id from accounts`).map(
        ({ id }) => id,
      ),
    );
    const beforeRound = hasDays ? yield* snapshot : new Map<string, Totals>();
    const today = day;
    if (OPT.has("stale") && dice.chance(0.4)) {
      const { id } = dice.pick(truths);
      const days = dice.pick([2, 20, 31, 60]);
      yield* sql`update accounts set updated_at = now() - make_interval(days => ${days}) where id = ${id}`;
    }
    // New names, in the game.
    if (OPT.has("names")) {
      if (dice.chance(0.5)) {
        const a = dice.pick(truths);
        const b = dice.pick(truths);
        if (OPT.has("swaps")) [a.name, b.name] = [b.name, a.name];
      }
      if (dice.chance(0.4)) {
        const a = dice.pick(truths);
        const b = dice.pick(truths);
        const fresh = nextNames.shift() ?? "Z";
        if (a !== b && dice.chance(0.6)) {
          const freed = a.name;
          a.name = fresh;
          b.name = freed;
        } else a.name = fresh;
      }
    }
    for (const truth of truths) {
      if (dice.chance(0.4)) continue;
      const times = dice.pick([1, 1, 2, 3]);
      for (let i = 0; i < times; i++) {
        if (dice.chance(0.6)) progress(truth);
        const body = bodyOf(truth);
        const kind = dice.next();
        if (kind < 0.75) {
          work.push(guard("sync", syncOf(body)));
          if (dice.chance(0.3)) work.push(guard("sync", syncOf(body)));
        } else if (kind < 0.9) {
          if (truth.countsKills)
            work.push(
              guard(
                "records",
                asRequest(
                  bossRecords.report(truth.id, {
                    killCounts: { zulrah: KC[truth.zulrah] ?? 0 },
                    personalBests: {},
                  }),
                ),
              ),
            );
        } else if (OPT.has("files")) {
          truth.files += 1;
          const bytes = new TextEncoder().encode(truth.tag);
          work.push(
            guard(
              "upload",
              asRequest(
                Effect.gen(function* () {
                  const { username } = yield* players.get(truth.id);
                  yield* modelFiles.save(username, {
                    player: { bytes, contentType: "a/b" },
                    pet: null,
                  });
                }),
              ),
            ),
          );
        } else
          work.push(
            guard(
              "page",
              asRequest(players.setDefaultClogPage(truth.id, "Zulrah")),
            ),
          );
      }
      if (OPT.has("delete") && dice.chance(0.08))
        work.push(guard("delete", asRequest(players.remove(truth.id))));
      if (OPT.has("ban") && dice.chance(0.08)) {
        truth.banned = true;
        work.push(
          guard(
            "ban",
            asRequest(
              bans.ban({
                accountId: truth.id,
                reason: "private_server",
                removesProfile: false,
                username: truth.name,
              } as never),
            ),
          ),
        );
      }
    }
    if (dice.chance(0.2))
      work.push(guard("sweep", asRequest(names.sweepStaleClaims)));
    const passesMidnight = hasDays && dice.chance(0.5);
    if (passesMidnight)
      work.push(
        jitter().pipe(
          Effect.andThen(jitter()),
          Effect.andThen(TestClock.setTime(day0 + day * 86_400_000 + 200)),
        ),
      );
    yield* Effect.all(work, { concurrency: "unbounded" });
    if (hasDays) {
      const afterRound = yield* snapshot;
      const put = (
        to: typeof least,
        date: string,
        totals: Map<string, Totals>,
      ) => {
        for (const [id, value] of totals) {
          const days = to.get(id) ?? new Map<string, Totals>();
          to.set(id, days.set(date, value));
        }
      };
      if (passesMidnight) {
        put(least, isoOf(today), beforeRound);
        put(most, isoOf(today), afterRound);
        day += 1;
      }
      put(least, isoOf(day), afterRound);
      put(most, isoOf(day), afterRound);
      // A new profile starts without the days of the old one.
      if (!OPT.has("delete")) yield* checkHistory;
      if (dice.chance(0.6)) day += 1 + dice.upTo(3);
      yield* TestClock.setTime(day0 + day * 86_400_000);
    }
    if (OPT.has("files") && OPT.has("filecheck")) {
      const rows = yield* sql<{
        readonly id: string;
        readonly username: string;
      }>`select id, username from accounts`;
      for (const [key, tag] of outside.files) {
        const owner = rows.find(
          ({ username }) => username.toLowerCase() === key,
        );
        if (owner && !owner.id.startsWith(tag))
          problem(`file of someone else (round ${round}) ${key}`);
      }
    }
    yield* check(`round ${round}`);
    if (OPT.has("ban")) {
      for (const truth of truths) {
        if (truth.banned && dice.chance(0.5)) {
          truth.banned = false;
          yield* sql`delete from bans where account_id = ${truth.id}`;
        }
      }
    }
  }

  // It calms down.
  outside.onKv = () => Effect.void;
  outside.onFile = () => Effect.void;
  yield* sql`delete from bans`;
  for (let i = 0; i < 3; i++) {
    for (const truth of truths)
      yield* guard("last sync", syncOf(bodyOf(truth)));
  }
  yield* check("end");
  if (hasDays && !OPT.has("delete")) yield* checkHistory;

  const rows = yield* sql<{
    readonly id: string;
    readonly username: string;
    readonly pendingUsername: string | null;
    readonly xp: ReadonlyArray<number>;
    readonly kills: Record<string, number>;
  }>`
    select id, username, pending_username, xp, highest_kill_counts as kills
    from accounts
    left join player_skills on player_skills.account_id = id
    left join boss_records on boss_records.account_id = id
  `;
  for (const truth of truths) {
    const row = rows.find(({ id }) => id === truth.id);
    if (!row) {
      problem("gone");
      continue;
    }
    if (row.username !== truth.name || row.pendingUsername !== null)
      problem(
        `name at the end: ${row.username} / ${row.pendingUsername}, not ${truth.name}`,
      );
    if (row.xp[(SKILL_METRICS["Attack"] ?? 0) - 1] !== XP[truth.attack])
      problem("attack at the end");
    if (row.xp[(SKILL_METRICS["Slayer"] ?? 0) - 1] !== XP[truth.slayer])
      problem("slayer at the end");
    if (row.kills?.["Zulrah"] !== KC[truth.zulrah])
      problem(
        `zulrah at the end ${JSON.stringify(row.kills)} not ${KC[truth.zulrah]}`,
      );
    if (OPT.has("files")) {
      const file = outside.files.get(truth.name.toLowerCase());
      if (file !== undefined && file !== truth.tag)
        problem(`file at the end is ${file}'s`);
      if (file === undefined && truth.files > 0)
        problem("file at the end is gone");
    }
  }
  return problems;
});

describe.runIf(RUNS > 0)("random orders", () => {
  it.effect(
    "saves what is true",
    () =>
      Effect.gen(function* () {
        const found = new Map<string, Array<number>>();
        for (let seed = FIRST; seed < FIRST + RUNS; seed++) {
          const problems = yield* run(seed).pipe(Effect.provide(RaceLayer));
          for (const one of problems) {
            const kind = one.replace(/\d+/g, "#").slice(0, 160);
            found.set(kind, [...(found.get(kind) ?? []), seed]);
          }
        }
        assert.deepStrictEqual(Object.fromEntries(found), {});
      }),
    3_600_000,
  );
});
