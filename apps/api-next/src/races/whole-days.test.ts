import { it } from "@effect/vitest";
import { Clock, DateTime, Effect, Fiber, Predicate, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";

import { METRIC_NAMES } from "@runeprofile/runescape/history-metrics";

import { Bans } from "../bans/bans.ts";
import { BossRecords } from "../boss-records/boss-records.ts";
import { HiscoreChecks } from "../hiscores/hiscore-checks.ts";
import { Names } from "../names/names.ts";
import { Players } from "../players/players.ts";
import {
  openProfile,
  planChecks,
  ranked,
  runMinute,
  turnChecksOn,
} from "../testing/hiscore-checks.ts";
import { asRequest } from "../testing/request.ts";
import { accountIdOf } from "../testing/rows.ts";
import { TestLayer, World, sleep, sync } from "../testing/world.ts";

/**
 * A few players over weeks, in any order. What the game knows is the truth, and
 * what we have has to agree with it after each sync.
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const XP = [
  12_900_000, 13_000_000, 13_034_500, 14_000_000, 15_100_000, 16_000_000,
  20_200_000, 21_000_000, 25_100_000, 30_300_000,
];
const KILLS = [
  480, 502, 760, 990, 1_010, 1_800, 2_400, 2_510, 4_990, 5_020, 9_900, 10_050,
];
const AT_99 = 13_034_431;
const [WHIP, SNAKELING] = [4151, 12921];

const Step = Schema.Struct({
  what: Schema.Literals([
    "play",
    "play",
    "play",
    "sync",
    "sync",
    "wait",
    "wait",
    "wait",
    "check",
    "check",
    "check",
    "wait, check",
    "wait, check",
    "wait, check",
    "kills",
    "loading",
    "twice",
    "together",
    "rename",
    "take over",
    "take over",
    "take over",
    "lose name",
    "log page",
    "plan",
    "sweep",
    "delete",
    "delete together",
    "resync",
    "ban",
    "overlap",
    "stopped sync",
    "stopped check",
    "all at once",
    "all at once",
    "mobile",
    "phone",
    "phone",
    "two devices",
    "hiscores behind",
    "hiscores down",
    "ban for good",
    "make again",
    "freed at once",
    "freed at once",
  ]),
  who: Schema.Literals([0, 1, 2]),
  n: Schema.Literals([0, 1, 2, 3, 4, 5, 6, 7]),
});
type Step = typeof Step.Type;

/** A step that is worth more often than chance gives it. */
const expand = (step: Step): ReadonlyArray<Step> => {
  const { who, n } = step;
  const hour30 = { what: "wait", who, n: 3 } as const;
  const check = { what: "check", who, n } as const;
  if (step.what === "wait, check") return [hour30, check];
  if (step.what === "make again") {
    return [
      { what: "delete", who, n: 0 },
      ...(n > 3 ? [{ what: "loading", who, n } as const] : []),
      { what: "sync", who, n },
      hour30,
      { what: "mobile", who, n },
      check,
    ];
  }
  if (step.what === "phone") {
    // Kills that their plugin doesn't count, and a sync that has fewer.
    return [
      { what: "mobile", who, n: n % 2 === 0 ? 1 : 5 },
      hour30,
      check,
      { what: "play", who, n: n > 3 ? 4 : 0 },
      { what: "sync", who, n },
      hour30,
      check,
    ];
  }
  if (step.what !== "take over") return [step];
  return [
    { what: "rename", who, n: n % 2 === 0 ? 1 : 5 },
    hour30,
    check,
    ...(n > 3 ? [{ what: "play", who, n } as const] : []),
    ...(n > 4 ? [{ what: "kills", who, n } as const] : []),
  ];
};

const FIRST: ReadonlyArray<Step> = [
  { what: "sync", who: 0, n: 0 },
  { what: "sync", who: 1, n: 0 },
  { what: "sync", who: 2, n: 0 },
];

interface Character {
  name: string;
  attack: number;
  mining: number;
  kills: number;
}

interface Totals {
  readonly attack: number;
  readonly mining: number;
  readonly kills: number;
}
const NOTHING: Totals = { attack: 0, mining: 0, kills: 0 };

interface Player extends Character {
  readonly id: ReturnType<typeof accountIdOf>;
  readonly countsKills: boolean;
  /** What the plugin counts on each device. It misses what they do elsewhere. */
  readonly counted: [number, number];
  /** Gets better, so the plugin has something new about a boss. */
  best: number;
  /** Once their kills went down, they can pass a milestone again. */
  hasFewerKills: boolean;
  /** When anyone could last tell us their XP: the plugin, or the hiscores. */
  toldAt: number;
  /** What Discord heard, before the sync that takes it back. */
  takenBack: ReadonlyArray<string>;
  /** How much of what Discord heard is from before their last sync. */
  confirmed: number;
  /** A check may have found numbers of who had their name. */
  sawOthers: boolean;
  items: number;
  /** A pet, of which the plugin sends how many more there are. */
  pets: number;
  petsSent: number;
  isBanned: boolean;
  /** A Worker stopped, so Discord may not have heard of something. */
  isUntold: boolean;
  /** Posted about someone else who had their name, so it can come again. */
  posted: ReadonlyArray<string>;
  /** What their plugin sent, since they have a profile. */
  reported: Totals;
  hasProfile: boolean;
  /** Numbers of someone else that nobody can tell from theirs. */
  isMixedUp: boolean;
  /** When we last heard how much XP they have, if that is sure. */
  seenAt: number;
  /** When they got to 99. */
  readonly maxedAt: { attack: number; mining: number };
  readonly days: Map<string, { readonly low: Totals; readonly high: Totals }>;
}

const totalsOf = ({ attack, mining, kills }: Character): Totals => ({
  attack: XP[attack] ?? 0,
  mining: XP[mining] ?? 0,
  kills: KILLS[kills] ?? 0,
});

/** Moves the clock of Postgres too, which can only be behind the real one. */
const makeClock = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`create schema clock`;
  yield* sql`create table clock.shift (ms double precision not null)`;
  yield* sql`insert into clock.shift values (0)`;
  for (const name of ["now", "statement_timestamp"]) {
    yield* sql.unsafe(`
      create function clock.${name}() returns timestamptz language sql stable
      as $$ select pg_catalog.${name}() + make_interval(secs => (select ms from clock.shift) / 1000) $$
    `);
  }
  const columns = yield* sql<{ readonly t: string; readonly c: string }>`
    select table_name as t, column_name as c from information_schema.columns
    where table_schema = 'public' and column_default ilike '%now()%'
  `;
  for (const { t, c } of columns) {
    yield* sql.unsafe(
      `alter table "${t}" alter column "${c}" set default clock.now()`,
    );
  }
  // For the connections that are made from now on.
  const [here] = yield* sql<{ readonly name: string }>`
    select current_database() as name
  `;
  yield* sql`
    alter database ${sql(here?.name ?? "")}
    set search_path to clock, public, pg_catalog
  `;
  // And for those that there are. Idle ones get these before new ones are made.
  yield* Effect.all(
    Array.from(
      { length: 5 },
      () =>
        sql`select set_config('search_path', 'clock, public, pg_catalog', false), pg_sleep(0.1)`,
    ),
    { concurrency: "unbounded" },
  );
  const sync = Effect.gen(function* () {
    const shift =
      (yield* Clock.currentTimeMillis) -
      (yield* TestClock.withLive(Clock.currentTimeMillis));
    yield* sql`update clock.shift set ms = ${shift}`;
  });
  return { sync };
});

interface Saved {
  readonly username: string;
  readonly pendingUsername: string | null;
  readonly totalsDay: string | null;
  readonly updatedAt: string;
  readonly xpKnownAt: string;
  readonly xp: ReadonlyArray<number | null> | null;
  readonly kills: { readonly [boss: string]: number } | null;
  readonly items: {
    readonly ids: ReadonlyArray<number>;
    readonly quantities: ReadonlyArray<number>;
  } | null;
  readonly raisedFrom: string | null;
  readonly isOnHold: boolean | null;
  readonly forceResync: boolean;
  readonly events: ReadonlyArray<{
    readonly type: string;
    readonly data: { readonly [key: string]: unknown };
    readonly at: string;
  }>;
  readonly history: ReadonlyArray<{
    readonly month: string;
    readonly days: ReadonlyArray<number>;
    readonly metrics: ReadonlyArray<number>;
    readonly totals: ReadonlyArray<number>;
  }>;
}

const read = Effect.fnUntraced(function* (id: string) {
  const sql = yield* SqlClient.SqlClient;
  const [row] = yield* sql<Saved>`
    select
      username,
      pending_username,
      totals_day::text,
      updated_at::text,
      coalesce(
        (select xp_known_at from hiscore_checks where account_id = id),
        updated_at
      )::text as xp_known_at,
      (select xp from player_skills where account_id = id),
      (select highest_kill_counts from boss_records where account_id = id) as kills,
      (select to_jsonb(player_items) from player_items where account_id = id) as items,
      force_resync,
      (select misses < 0 from hiscore_checks where account_id = id) as is_on_hold,
      (select raised_from::text from hiscore_checks where account_id = id),
      (
        select coalesce(json_agg(json_build_object('type', type, 'data', data, 'at', created_at::text) order by created_at), '[]')
        from activities where account_id = accounts.id
      ) as events,
      (
        select coalesce(json_agg(json_build_object(
          'month', month, 'days', days, 'metrics', metrics, 'totals', totals
        ) order by month), '[]')
        from player_history where account_id = accounts.id
      ) as history
    from accounts where id = ${id}
  `;
  return row;
});

const metricOf = (name: string) =>
  [...METRIC_NAMES].find(([, known]) => known === name)?.[0] ?? 0;
const METRIC = {
  attack: metricOf("Attack"),
  mining: metricOf("Mining"),
  kills: metricOf("Zulrah"),
};

const valueOn = (saved: Saved, metric: number, day: string) => {
  let value = 0;
  for (const { month, days, metrics, totals } of saved.history) {
    days.forEach((d, i) => {
      const date = `${month.slice(0, 8)}${String(d).padStart(2, "0")}`;
      if (metrics[i] === metric && date <= day) value = totals[i] ?? 0;
    });
  }
  return value;
};

const keyOf = ({ type, data }: { type: string; data: object }) =>
  `${type} ${JSON.stringify(data)}`;

/** Hiscores that are down are asked again a bit later. */
const whileTimePasses = Effect.fnUntraced(function* <A, E, R>(
  work: Effect.Effect<A, E, R>,
) {
  const fiber = yield* Effect.forkChild(work, { startImmediately: true });
  for (let turn = 0; fiber.pollUnsafe() === undefined; turn++) {
    yield* sleep(3);
    // Most steps are done by then, or move the clock themselves.
    if (turn > 50) yield* TestClock.adjust("100 millis");
  }
  return yield* Fiber.join(fiber);
});

const simulate = Effect.fnUntraced(function* (steps: ReadonlyArray<Step>) {
  const world = yield* World;
  const names = yield* Names;
  const bans = yield* Bans;
  const hiscoreChecks = yield* HiscoreChecks;
  const sql = yield* SqlClient.SqlClient;
  const players = yield* Players;
  const bossRecords = yield* BossRecords;

  const start =
    Math.floor((yield* Clock.currentTimeMillis) / DAY) * DAY - 250 * DAY;
  yield* TestClock.setTime(start + 20 * HOUR);
  const { sync: syncClocks } = yield* makeClock;
  yield* syncClocks;
  yield* turnChecksOn();

  const all: ReadonlyArray<Player> = ["One", "Two", "Three"].map((name, i) => ({
    id: accountIdOf(name),
    name,
    attack: 0,
    mining: 1,
    kills: 0,
    items: 1,
    pets: 1,
    petsSent: 0,
    isBanned: false,
    posted: [],
    isUntold: false,
    countsKills: i < 2,
    counted: [KILLS[0] ?? 0, 0],
    best: 1_000,
    hasFewerKills: false,
    toldAt: 0,
    takenBack: [],
    confirmed: 0,
    sawOthers: false,
    reported: NOTHING,
    hasProfile: false,
    isMixedUp: false,
    seenAt: 0,
    maxedAt: { attack: 0, mining: 0 },
    days: new Map(),
  }));
  const others: Array<Character> = [];
  let fresh = 0;

  const today = Effect.map(DateTime.now, DateTime.formatIsoDateUtc);
  /** Who each name on the hiscores is, and what it says about them. */
  let shown = new Map<string, { who: Character; totals: Totals }>();
  let isBehind = false;
  let outage: "no" | "down" | "missing" | "cut short" = "no";
  const seeWorld = () => {
    if (!isBehind) {
      shown = new Map(
        [...others, ...all].map((who) => [
          who.name,
          { who, totals: totalsOf(who) },
        ]),
      );
    }
    world.hiscoresOf.clear();
    for (const [name, { totals }] of shown) {
      const skills = { Attack: totals.attack, Mining: totals.mining };
      world.hiscoresOf.set(
        name,
        outage === "down"
          ? "down"
          : outage === "missing"
            ? null
            : outage === "cut short"
              ? { skills }
              : ranked(skills, { Zulrah: totals.kills }),
      );
    }
  };
  const remember = Effect.gen(function* () {
    const day = yield* today;
    for (const player of all) {
      player.days.set(day, { low: player.reported, high: totalsOf(player) });
    }
  });

  const bodyOf = (player: Player) => {
    const { attack, mining } = totalsOf(player);
    const [kills] = player.counted;
    return {
      id: player.id,
      username: player.name,
      clan: { name: "The Pax", rank: 1, icon: 1, title: "" },
      skills: { Attack: attack, Mining: mining },
      killCounts: player.countsKills ? { zulrah: kills, vorkath: 1 } : {},
      personalBests: player.countsKills ? { zulrah: player.best } : {},
      items: {
        [WHIP]: player.items,
        ...(player.petsSent === 0 && { [SNAKELING]: player.pets }),
      },
      itemDeltas:
        player.petsSent > 0 && player.pets > player.petsSent
          ? { [SNAKELING]: player.pets - player.petsSent }
          : {},
    };
  };
  const postedOf = (player: Player) =>
    world.posted
      .filter(({ accountId }) => accountId === player.id)
      .flatMap(({ activities }) => activities.map(keyOf));
  const hasFewerKills = (player: Player) =>
    player.countsKills && player.counted[0] < totalsOf(player).kills;
  const canPassAgain = (player: Player, event: string) =>
    player.hasFewerKills && event.startsWith("kc_milestone");

  /** Before a sync: if a check brought numbers that aren't theirs. */
  const wasMixedUp = Effect.fnUntraced(function* (player: Player) {
    const saved = yield* read(player.id);
    if (!saved || saved.raisedFrom === null) return false;
    const truth = totalsOf(player);
    const xp = saved.xp ?? [];
    const isLower =
      (xp[METRIC.attack - 1] ?? 0) > truth.attack ||
      (xp[METRIC.mining - 1] ?? 0) > truth.mining;
    if (isLower) {
      player.hasFewerKills ||= hasFewerKills(player);
      player.takenBack = postedOf(player).slice(player.confirmed);
      player.posted = [...player.posted, ...postedOf(player)];
    }
    const isMixedUp =
      (saved.username !== player.name || player.sawOthers) && !isLower;
    player.sawOthers = false;
    return isMixedUp;
  });
  let noted = 0;
  /** Names on the hiscores can still have the numbers of someone else. */
  const noteLookups = Effect.gen(function* () {
    const lookups = world.lookedUp.slice(noted);
    noted = world.lookedUp.length;
    if (lookups.length === 0) return;
    for (const player of all) {
      const saved = yield* read(player.id);
      for (const { name } of lookups) {
        const found = shown.get(name);
        if (!found || found.who === player) continue;
        if (saved?.username === name || namesBefore.get(player) === name) {
          player.sawOthers = true;
        }
        if (player.name === name && !player.countsKills) {
          player.isMixedUp = true;
        }
      }
    }
  });
  const namesBefore = new Map<Player, string>();

  const lines: Array<string> = [];
  const fail = (what: string): never => {
    throw new Error(`${what}\n${lines.join("\n")}`);
  };

  const afterSync = Effect.fnUntraced(function* (
    player: Player,
    /** The kills that their plugins sent. */
    told: ReadonlyArray<number> = [player.counted[0]],
  ) {
    if (player.isBanned) return;
    yield* noteLookups;
    player.reported = {
      ...totalsOf(player),
      kills: Math.max(player.reported.kills, ...told),
    };
    player.seenAt = yield* Clock.currentTimeMillis;
    player.hasProfile = true;
    player.confirmed = postedOf(player).length;
    yield* remember;
    const saved = yield* read(player.id);
    if (!saved) return fail("no profile after a sync");
    player.petsSent = player.pets;
    const counts = Object.fromEntries(
      (saved.items?.ids ?? []).map((id, i) => [id, saved.items?.quantities[i]]),
    );
    if (counts[WHIP] !== player.items) fail(`${counts[WHIP]} whips`);
    if (counts[SNAKELING] !== player.pets) {
      fail(`${counts[SNAKELING]} pets, not ${player.pets}`);
    }
    if (saved.username !== player.name && saved.pendingUsername !== player.name)
      fail(`${player.name} is ${saved.username}`);
    if (player.isMixedUp) return;
    const truth = totalsOf(player);
    const xp = saved.xp ?? [];
    if (xp[METRIC.attack - 1] !== truth.attack) fail("other Attack XP");
    if (xp[METRIC.mining - 1] !== truth.mining) fail("other Mining XP");
    const kills = saved.kills?.["Zulrah"] ?? 0;
    if (kills > truth.kills) fail(`${kills} kills of ${truth.kills}`);
    if (kills < player.reported.kills && player.countsKills)
      fail(`${kills} kills, not ${player.reported.kills}`);
    for (const [day, { low, high }] of player.days) {
      if (day >= (saved.totalsDay ?? "")) continue;
      for (const key of ["attack", "mining", "kills"] as const) {
        const value = valueOn(saved, METRIC[key], day);
        if (key === "kills" && !player.countsKills) continue;
        if (value < low[key] || value > high[key]) {
          fail(
            `${player.name} had ${value} ${key} on ${day}, not ${low[key]} to ${high[key]}`,
          );
        }
      }
    }
    for (const { data, type } of saved.events) {
      const most = Math.max(truth.attack, truth.mining);
      if (type === "xp_milestone" && Number(data["xp"]) > most) {
        fail(`${player.name} never had ${JSON.stringify(data)}`);
      }
      if (type === "kc_milestone" && Number(data["kc"]) > truth.kills) {
        fail(`${player.name} never had ${JSON.stringify(data)}`);
      }
    }
  });

  const checkAlways = Effect.gen(function* () {
    for (const player of all) {
      const saved = yield* read(player.id);
      if (!saved) continue;
      if (player.isMixedUp) continue;
      const events = saved.events.map(keyOf);
      const twice = events.filter(
        (event, i) =>
          events.indexOf(event) !== i && !canPassAgain(player, event),
      );
      if (twice.length > 0) fail(`${player.name} has ${twice.join()} twice`);
      const posted = postedOf(player);
      const again = posted.filter(
        (event, i) =>
          posted.indexOf(event) !== i &&
          !player.posted.includes(event) &&
          !canPassAgain(player, event),
      );
      if (again.length > 0) {
        fail(`Discord heard of ${again.join()} of ${player.name} twice`);
      }
      const now = yield* Clock.currentTimeMillis;
      const untold = saved.events
        // Kills that turn out to be theirs later than that are no news.
        .filter(
          ({ at }) => now - Date.parse(`${at.replace(" ", "T")}Z`) < 8 * DAY,
        )
        .map(keyOf)
        .filter((event) => !posted.includes(event));
      if (untold.length > 0 && !player.isUntold)
        fail(`Discord never heard of ${untold.join()}`);
      for (const { days } of saved.history) {
        if (days.some((day, i) => day < (days[i - 1] ?? 0))) {
          fail("days in another order");
        }
      }
    }
  });

  const syncOf = (player: Player, body: object = {}) =>
    sync({ ...bodyOf(player), ...body }).pipe(
      Effect.catchIf(
        (error) =>
          player.isBanned &&
          Predicate.hasProperty(error, "_tag") &&
          error._tag === "Banned",
        () => Effect.void,
      ),
    );
  const makeSync = Effect.fnUntraced(function* (
    player: Player,
    body: object = {},
  ) {
    player.isMixedUp ||= yield* wasMixedUp(player);
    yield* syncOf(player, body);
  });

  const reach99 = Effect.fnUntraced(function* (player: Player, before: Totals) {
    for (const key of ["attack", "mining"] as const) {
      if (before[key] < AT_99 && totalsOf(player)[key] >= AT_99) {
        player.maxedAt[key] = yield* Clock.currentTimeMillis;
      }
    }
  });

  const act = Effect.fnUntraced(function* ({ what, who, n }: Step) {
    const player = all[who];
    if (!player) return;
    const other = all[(who + 1) % 3] ?? player;
    switch (what) {
      case "mobile": {
        const before = totalsOf(player);
        player.attack = Math.min(player.attack + (n % 2), XP.length - 1);
        player.mining = Math.min(
          player.mining + (n > 5 ? 1 : 0),
          XP.length - 1,
        );
        player.kills = Math.min(player.kills + (n % 3), KILLS.length - 1);
        player.items += n % 5 === 0 ? 1 : 0;
        yield* reach99(player, before);
        seeWorld();
        yield* remember;
        return;
      }
      case "two devices": {
        player.isMixedUp ||= yield* wasMixedUp(player);
        if (n % 2 === 0) player.counted[1] = totalsOf(player).kills;
        const [first, second] = player.counted;
        yield* Effect.all(
          [
            syncOf(player),
            Effect.andThen(
              sleep(n * 2),
              syncOf(player, {
                killCounts: player.countsKills
                  ? { zulrah: second, vorkath: 2 }
                  : {},
                items: {},
                itemDeltas: {},
              }),
            ),
          ],
          { concurrency: "unbounded" },
        );
        return yield* afterSync(player, [first, second]);
      }
      case "hiscores behind":
        isBehind = !isBehind;
        return seeWorld();
      case "hiscores down":
        outage =
          outage === "no"
            ? ((["down", "missing", "cut short"] as const)[n % 3] ?? "no")
            : "no";
        return seeWorld();
      case "ban for good":
        if (n > 2 || !player.hasProfile || player.isBanned) return;
        yield* asRequest(
          bans.ban({
            accountId: player.id,
            reason: "other",
            removesProfile: true,
          }),
        );
        forget(player);
        player.isBanned = true;
        if (yield* read(player.id)) fail("still has a profile");
        return;
      case "freed at once": {
        // They have a name that someone else wants, and get another one.
        const third = all[(who + 2) % 3] ?? player;
        for (const one of all) one.isMixedUp ||= yield* wasMixedUp(one);
        const old = player.name;
        player.name = `Name ${(fresh += 1)}`;
        other.name = old;
        seeWorld();
        // They have to wait for it.
        yield* syncOf(other);
        yield* afterSync(other);
        for (const { id } of all) {
          const saved = yield* read(id);
          if (saved) yield* openProfile(saved.username);
        }
        const isRemoved = n % 4 === 0 && other.hasProfile;
        const isOnMobile = n % 2 === 1;
        yield* Effect.all(
          [
            runMinute,
            Effect.andThen(sleep(n * 2), syncOf(player)),
            Effect.andThen(
              sleep(n * 3 + 4),
              isRemoved
                ? asRequest(players.remove(other.id)).pipe(Effect.ignore)
                : syncOf(other),
            ),
            Effect.andThen(
              sleep(n * 3),
              players
                .setDefaultClogPage(other.id, "Zulrah")
                .pipe(Effect.ignoreCause),
            ),
            Effect.andThen(sleep(n * 3), names.sweepStaleClaims),
            isOnMobile ? Effect.andThen(sleep(n), syncOf(third)) : Effect.void,
          ],
          { concurrency: "unbounded" },
        );
        yield* noteLookups;
        for (const one of [player, other, ...(isOnMobile ? [third] : [])]) {
          const name = namesBefore.get(one);
          one.isMixedUp ||=
            one.sawOthers || (name !== undefined && name !== one.name);
        }
        if (isRemoved) {
          forget(other);
          if (yield* read(other.id)) fail("still has a profile");
        }
        yield* syncClocks;
        yield* afterSync(player);
        if (!isRemoved) yield* afterSync(other);
        if (isOnMobile) yield* afterSync(third);
        // Whoever stopped halfway gets it from the next one.
        yield* names.sweepStaleClaims;
        const taken = yield* sql<{ readonly n: number }>`
          select count(*)::int as n from accounts as waiting
          where pending_username is not null and not exists (
            select from accounts as holder
            where lower(holder.username) = lower(waiting.pending_username)
          )
        `;
        if (taken[0]?.n !== 0) fail("waits for a name that nobody has");
        return;
      }
      case "play": {
        const up = (from: number, by: number, list: ReadonlyArray<number>) =>
          Math.min(from + by, list.length - 1);
        const before = totalsOf(player);
        player.attack = up(player.attack, n % 2, XP);
        player.mining = up(player.mining, n % 3 === 0 ? 1 : 0, XP);
        player.kills = up(player.kills, n % 4 > 1 ? 1 : 0, KILLS);
        player.best -= 1;
        // The game says how many there are at each kill.
        if (n % 4 > 1) player.counted[0] = totalsOf(player).kills;
        yield* reach99(player, before);
        player.items += n % 5 === 0 ? 1 : 0;
        player.pets += n % 3 === 1 ? 1 : 0;
        seeWorld();
        yield* remember;
        return;
      }
      case "sync":
        yield* makeSync(player);
        return yield* afterSync(player);
      case "twice":
        player.isMixedUp ||= yield* wasMixedUp(player);
        other.isMixedUp ||= yield* wasMixedUp(other);
        yield* Effect.all([syncOf(player), syncOf(player), syncOf(other)], {
          concurrency: "unbounded",
        });
        yield* afterSync(player);
        return yield* afterSync(other);
      case "loading": {
        const saved = yield* read(player.id);
        const isUnsure =
          player.sawOthers ||
          (saved?.raisedFrom != null && saved.username !== player.name);
        yield* makeSync(player, {
          skills: { Attack: 0, Mining: 0 },
          killCounts: {},
          items: {},
          itemDeltas: {},
        });
        // Only real numbers can tell.
        player.sawOthers = isUnsure;
        if (!player.isBanned) {
          if (!player.hasProfile) player.seenAt = 0;
          player.hasProfile = true;
        }
        return;
      }
      case "resync":
        yield* sql`update accounts set force_resync = true where id = ${player.id}`;
        return;
      case "ban":
        if (!player.isBanned) {
          if (!player.hasProfile) return;
          yield* asRequest(
            bans.ban({
              accountId: player.id,
              reason: "other",
              removesProfile: false,
            }),
          );
          player.isBanned = true;
        } else {
          yield* sql`delete from bans where account_id = ${player.id}`;
          player.isBanned = false;
        }
        return;
      case "overlap": {
        for (const { id } of all) {
          const saved = yield* read(id);
          if (saved) yield* openProfile(saved.username);
        }
        const fiber = yield* Effect.forkChild(
          Effect.all(
            [
              hiscoreChecks.run,
              hiscoreChecks.run,
              Effect.andThen(sleep(n), hiscoreChecks.run),
              names.sweepStaleClaims,
              planChecks,
              planChecks,
            ],
            { concurrency: "unbounded" },
          ),
          { startImmediately: true },
        );
        while (fiber.pollUnsafe() === undefined) {
          yield* sleep(3);
          yield* TestClock.adjust("250 millis");
        }
        yield* Fiber.join(fiber);
        yield* remember;
        return yield* syncClocks;
      }
      case "stopped sync": {
        player.isMixedUp ||= yield* wasMixedUp(player);
        const had = yield* read(player.id);
        yield* Effect.raceFirst(syncOf(player), sleep(3 + n * 5));
        // The plugin doesn't know if its loot arrived, so the next one has all.
        player.petsSent = 0;
        player.isUntold = true;
        const has = yield* read(player.id);
        if (!has || has.updatedAt === had?.updatedAt || player.isBanned) return;
        player.seenAt = yield* Clock.currentTimeMillis;
        player.hasProfile = true;
        player.reported = {
          ...totalsOf(player),
          kills: Math.max(player.reported.kills, player.counted[0]),
        };
        yield* remember;
        return;
      }
      case "stopped check": {
        for (const { id } of all) {
          const saved = yield* read(id);
          if (saved) yield* openProfile(saved.username);
        }
        const fiber = yield* Effect.forkChild(hiscoreChecks.run, {
          startImmediately: true,
        });
        for (let i = 0; i < n * 2; i++) {
          yield* sleep(3);
          yield* TestClock.adjust("100 millis");
        }
        yield* Fiber.interrupt(fiber);
        for (const one of all) one.isUntold = true;
        yield* remember;
        return yield* syncClocks;
      }
      case "all at once": {
        for (const { id } of all) {
          const saved = yield* read(id);
          if (saved) yield* openProfile(saved.username);
        }
        const third = all[(who + 2) % 3] ?? player;
        for (const one of [player, other]) {
          one.isMixedUp ||= yield* wasMixedUp(one);
        }
        const knownAs = new Map<Player, string | undefined>();
        for (const one of [player, other]) {
          knownAs.set(one, (yield* read(one.id))?.username);
        }
        const [kills] = player.counted;
        const isThirdRemoved = third.hasProfile && n % 3 === 0;
        yield* Effect.all(
          [
            runMinute,
            Effect.andThen(sleep(n * 3), syncOf(player)),
            Effect.andThen(sleep(n * 2), syncOf(other)),
            Effect.andThen(
              sleep(n * 3),
              player.countsKills
                ? asRequest(
                    bossRecords.report(player.id, {
                      killCounts: { zulrah: kills },
                      personalBests: {},
                    }),
                  ).pipe(Effect.ignore)
                : Effect.void,
            ),
            Effect.andThen(
              sleep(n * 4),
              players
                .setDefaultClogPage(other.id, "Zulrah")
                .pipe(Effect.ignore),
            ),
            Effect.andThen(sleep(n), names.sweepStaleClaims),
            Effect.andThen(
              sleep(n * 3),
              isThirdRemoved
                ? asRequest(players.remove(third.id)).pipe(Effect.ignore)
                : Effect.void,
            ),
          ],
          { concurrency: "unbounded" },
        );
        yield* noteLookups;
        for (const one of [player, other]) {
          const name = knownAs.get(one);
          one.isMixedUp ||=
            one.sawOthers || (name !== undefined && name !== one.name);
        }
        if (isThirdRemoved) forget(third);
        yield* syncClocks;
        yield* afterSync(player);
        return yield* afterSync(other);
      }
      case "kills": {
        const [kills] = player.counted;
        if (!player.countsKills) return;
        yield* asRequest(
          bossRecords.report(player.id, {
            killCounts: { zulrah: kills },
            personalBests: {},
          }),
        ).pipe(Effect.ignore);
        if (player.hasProfile && !player.isBanned) {
          player.reported = {
            ...player.reported,
            kills: Math.max(player.reported.kills, kills),
          };
        }
        yield* remember;
        return;
      }
      case "wait": {
        const hours = [5, 23, 26, 30, 49, 100, 200, 24 * 35][n] ?? 1;
        const end = (yield* Clock.currentTimeMillis) + hours * HOUR;
        while ((yield* Clock.currentTimeMillis) < end) {
          const now = yield* Clock.currentTimeMillis;
          const midnight = (Math.floor(now / DAY) + 1) * DAY;
          yield* TestClock.setTime(Math.min(end, midnight));
          yield* remember;
        }
        for (const key of world.kv.keys()) {
          if (/^(name-check|hiscore-check):/.test(key)) world.kv.delete(key);
          if (hours > 24 && key.startsWith("diff:")) world.kv.delete(key);
        }
        return yield* syncClocks;
      }
      case "check":
      case "plan":
        if (what === "plan") yield* planChecks;
        else
          for (const { id } of all) {
            const saved = yield* read(id);
            if (saved) yield* openProfile(saved.username);
          }
        yield* runMinute;
        yield* remember;
        return yield* syncClocks;
      case "together": {
        const saved = yield* read(player.id);
        if (saved) yield* openProfile(saved.username);
        player.isMixedUp ||= yield* wasMixedUp(player);
        const name = saved?.username;
        yield* Effect.all(
          [runMinute, Effect.andThen(sleep(n * 4), syncOf(player))],
          { concurrency: "unbounded" },
        );
        // The check can have been first.
        yield* noteLookups;
        player.isMixedUp ||=
          player.sawOthers || (name !== undefined && name !== player.name);
        yield* syncClocks;
        return yield* afterSync(player);
      }
      case "rename":
        if (n % 4 === 0) {
          [player.name, other.name] = [other.name, player.name];
        } else {
          if (n % 4 !== 3) {
            others.push({
              name: player.name,
              attack: Math.min(player.attack + 1 + (n % 3), XP.length - 1),
              mining: Math.min(player.mining + (n % 2), XP.length - 1),
              kills: Math.min(player.kills + (n % 3), KILLS.length - 1),
            });
          }
          player.name = `Name ${(fresh += 1)}`;
        }
        return seeWorld();
      case "lose name": {
        // Someone else gets better, whatever name they have.
        const stranger = others[n % Math.max(others.length, 1)];
        if (stranger) {
          stranger.attack = Math.min(stranger.attack + 1, XP.length - 1);
          stranger.kills = Math.min(stranger.kills + 1, KILLS.length - 1);
        }
        return seeWorld();
      }
      case "log page":
        if (player.hasProfile && !player.isBanned) {
          yield* players.setDefaultClogPage(player.id, "Zulrah");
        }
        return;
      case "sweep":
        return yield* names.sweepStaleClaims;
      case "delete": {
        if (!player.hasProfile || n > 2) return;
        yield* asRequest(players.remove(player.id));
        return forget(player);
      }
      case "delete together": {
        if (!player.hasProfile || n > 3) return;
        yield* Effect.all(
          [
            Effect.andThen(sleep(n * 3), asRequest(players.remove(player.id))),
            Effect.andThen(sleep(5), syncOf(player)),
          ],
          { concurrency: "unbounded" },
        );
        forget(player);
        if (yield* read(player.id)) player.hasProfile = true;
        return;
      }
    }
  });
  const forget = (player: Player) => {
    player.hasProfile = false;
    player.seenAt = Number.NaN;
    player.isMixedUp = false;
    player.sawOthers = false;
    player.hasFewerKills = false;
    player.confirmed = 0;
    player.petsSent = 0;
    player.posted = [];
    player.reported = NOTHING;
    player.days.clear();
    const others = world.posted.filter(
      ({ accountId }) => accountId !== player.id,
    );
    world.posted.splice(0, world.posted.length, ...others);
  };

  seeWorld();
  yield* remember;
  /** Levels that we find late, or that nobody hears about. */
  const checkNews = Effect.fnUntraced(function* (
    step: Step,
    before: ReadonlyMap<string, Before>,
    lookedUp: number,
    posted: number,
  ) {
    const now = yield* Clock.currentTimeMillis;
    const names = new Set(
      world.lookedUp.slice(lookedUp).map(({ name }) => name),
    );
    const isSync = ["sync", "twice", "together"].includes(step.what);
    for (const player of all) {
      const was = before.get(player.id);
      const saved = yield* read(player.id);
      if (!was || !saved || player.isMixedUp || player.isBanned) continue;
      const age = (now - was.seenAt) / DAY;
      const told = world.posted
        .slice(posted)
        .filter(({ accountId }) => accountId === player.id)
        .flatMap(({ activities }) => activities.map(keyOf));
      const isAsked = names.has(was.username) && was.username === player.name;
      for (const [key, name] of [
        ["attack", "Attack"],
        ["mining", "Mining"],
      ] as const) {
        const event = `level_up {"name":"${name}","level":99}`;
        const from = was.xp?.[METRIC[key] - 1] ?? 0;
        const to = saved.xp?.[METRIC[key] - 1] ?? 0;
        if (!isAsked || from >= AT_99 || to < AT_99 || isSync) continue;
        if (
          age <= 7.9 &&
          !told.includes(event) &&
          !was.forceResync &&
          !was.isOnHold
        )
          fail(
            `${player.name} reached 99 ${key}, known ${age.toFixed(1)} days ago, and nobody heard`,
          );
        if (age > 8.1 && told.includes(event))
          fail(
            `${player.name} reached 99 ${key} is news, known ${age.toFixed(1)} days ago`,
          );
      }
      if (isAsked && !isSync) player.seenAt = now;
    }
  });
  interface Before extends Saved {
    readonly seenAt: number;
  }

  const checkTold = Effect.fnUntraced(function* (
    { what, who }: Step,
    lookedUp: number,
    posted: number,
  ) {
    const now = yield* Clock.currentTimeMillis;
    const isWho = (player: Player, ...others: ReadonlyArray<number>) =>
      others.some((other) => all[(who + other) % 3] === player);
    const names = new Set(
      world.lookedUp.slice(lookedUp).map(({ name }) => name),
    );
    for (const player of all) {
      if (
        what === "freed at once" ||
        names.has(namesBefore.get(player) ?? "") ||
        (["twice", "all at once"].includes(what) && isWho(player, 0, 1)) ||
        (["sync", "two devices", "together"].includes(what) &&
          isWho(player, 0)) ||
        (["stopped sync", "delete together"].includes(what) && isWho(player, 0))
      ) {
        player.toldAt = now;
      }
      const saved = yield* read(player.id);
      if (saved && (saved.xp ?? []).some((xp) => xp !== null && xp > 0)) {
        const known = Date.parse(`${saved.xpKnownAt.replace(" ", "T")}Z`);
        if (known > player.toldAt + 60_000) {
          fail(`nobody told the XP of ${player.name} at ${saved.xpKnownAt}`);
        }
      }
      const told = world.posted
        .slice(posted)
        .filter(({ accountId }) => accountId === player.id)
        .flatMap(({ activities }) => activities.map(keyOf));
      const again = told.filter(
        (event) =>
          player.takenBack.includes(event) && !canPassAgain(player, event),
      );
      if (again.length > 0 && ["sync", "two devices"].includes(what)) {
        fail(`Discord heard of ${again.join()} again, from ${player.name}`);
      }
      player.takenBack = [];
    }
  });

  for (const step of [...FIRST, ...steps].flatMap(expand)) {
    const time = DateTime.formatIso(yield* DateTime.now);
    lines.push(`${time.slice(0, 16)} ${step.what} ${step.who} ${step.n}`);
    const before = new Map<string, Before>();
    for (const { id, seenAt } of all) {
      const saved = yield* read(id);
      if (saved) before.set(id, { ...saved, seenAt });
    }
    const [lookedUp, posted] = [world.lookedUp.length, world.posted.length];
    for (const player of all) {
      const saved = before.get(player.id);
      if (saved?.forceResync) player.hasFewerKills ||= hasFewerKills(player);
      if (saved) namesBefore.set(player, saved.username);
      else namesBefore.delete(player);
    }
    yield* act(step).pipe(
      whileTimePasses,
      Effect.catchCause((cause) =>
        Effect.die(new Error(`${lines.join("\n")}`, { cause })),
      ),
    );
    yield* noteLookups;
    yield* checkAlways;
    yield* checkTold(step, lookedUp, posted);
    if (["check", "plan", "overlap"].includes(step.what)) {
      yield* checkNews(step, before, lookedUp, posted);
      continue;
    }
    // A check in the middle of something else can have told, or not.
    for (const { name } of world.lookedUp.slice(lookedUp)) {
      for (const player of all) {
        const isSynced = player.seenAt === (yield* Clock.currentTimeMillis);
        if (namesBefore.get(player) === name && !isSynced) {
          player.seenAt = Number.NaN;
        }
      }
    }
  }
});

it.effect.prop(
  "whatever happens over weeks, we have what players did, once",
  {
    steps: Schema.Array(Step).check(
      Schema.isMinLength(15),
      Schema.isMaxLength(40),
    ),
  },
  ({ steps }) => simulate(steps).pipe(Effect.provide(TestLayer)),
  {
    arbitrary: {
      runs: Number(process.env["RUNS"] ?? 30),
      seed: process.env["SEED"],
    },
    timeout: 1_500_000,
  },
);
