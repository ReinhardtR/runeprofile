import { Clock, DateTime, type Duration, Effect, Fiber, Logger } from "effect";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";

import { insert } from "@runeprofile/database/testing";
import { xpListOf } from "@runeprofile/domain/player-state";
import { SKILLS } from "@runeprofile/runescape/skills";

import { PER_MINUTE_KEY } from "../hiscores/checks-per-minute.ts";
import { HiscoreChecks } from "../hiscores/hiscore-checks.ts";
import { asRequest } from "./request.ts";
import { accountIdOf } from "./rows.ts";
import { World, sleep } from "./world.ts";

type Numbers = { readonly [name: string]: number };

/** An answer of the hiscores, that has no rank in the other skills. */
export const ranked = (skills: Numbers, kills: Numbers = {}) => ({
  skills: {
    ...Object.fromEntries(SKILLS.map((name) => [name, -1])),
    ...skills,
  },
  kills,
});

export const turnChecksOn = Effect.fnUntraced(function* (perMinute = "240") {
  const world = yield* World;
  world.kv.set(PER_MINUTE_KEY, perMinute);
});

/** For a column. Days can be parts of one. */
export const ago = Effect.fnUntraced(function* (days: number) {
  const now = yield* DateTime.now;
  const time = DateTime.subtract(now, { seconds: days * 86_400 });
  return DateTime.formatIso(time).slice(0, -1);
});
export const dayAgo = (days: number) =>
  Effect.map(ago(days), (time) => time.slice(0, 10));

/** Saves someone whose plugin last sent something so many days ago. */
export const insertIdle = Effect.fnUntraced(function* (
  username: string,
  days: number,
  xp: Numbers = { Attack: 1_000, Mining: 2_000 },
  columns: { readonly [column: string]: unknown } = {},
) {
  yield* insert("accounts", {
    id: accountIdOf(username),
    username,
    accountType: 0,
    updatedAt: yield* ago(days),
    totalsDay: yield* dayAgo(days),
    ...columns,
  });
  yield* insert("player_skills", {
    accountId: accountIdOf(username),
    xp: xpListOf(Object.entries(xp).map(([name, xp]) => ({ name, xp }))),
  });
});

/** As if this much time went by for everything about players but history. */
export const letDaysPass = Effect.fnUntraced(function* (days: number) {
  const sql = yield* SqlClient.SqlClient;
  const time = sql`make_interval(secs => ${days * 86_400})`;
  yield* sql`
    update accounts set
      updated_at = updated_at - ${time},
      totals_day = (totals_day - ${time})::date
  `;
  yield* sql`
    update hiscore_checks set
      next_check_at = next_check_at - ${time},
      checked_at = checked_at - ${time},
      confirmed_at = confirmed_at - ${time},
      gained_at = gained_at - ${time},
      xp_known_at = xp_known_at - ${time},
      raised_from = (raised_from - ${time})::date,
      kill_reports = (
        select jsonb_agg(jsonb_set(
          report, '{at}', to_jsonb((report->>'at')::timestamp - ${time})
        ))
        from jsonb_array_elements(kill_reports) as report
      )
  `;
});

/** Gives everyone a turn right now, in this order. */
export const makeDue = Effect.fnUntraced(function* (
  ...names: ReadonlyArray<string>
) {
  const sql = yield* SqlClient.SqlClient;
  yield* Effect.forEach(
    names,
    (name, i) => sql`
      insert into hiscore_checks (account_id, next_check_at)
      values (${accountIdOf(name)}, timestamp '2020-01-01' + make_interval(secs => ${i}))
      on conflict (account_id) do update set next_check_at = excluded.next_check_at
    `,
  );
});

/** Goes on to this second of the next minute. */
export const waitUntilSecond = Effect.fnUntraced(function* (second: number) {
  const now = yield* Clock.currentTimeMillis;
  const minute = (Math.floor(now / 60_000) + 1) * 60_000;
  yield* TestClock.setTime(minute + second * 1_000);
});

/** What the cron of every minute does. Gives the numbers that it logs. */
export const runMinuteIn = Effect.fnUntraced(function* (step: Duration.Input) {
  const hiscoreChecks = yield* HiscoreChecks;
  const lines = new Array<unknown>();
  const logger = Logger.make(({ message }) => void lines.push(message));
  const fiber = yield* Effect.forkChild(
    hiscoreChecks.run.pipe(Effect.provide(Logger.layer([logger]))),
    { startImmediately: true },
  );
  while (fiber.pollUnsafe() === undefined) {
    // Gives the database a chance to answer in between.
    yield* sleep(3);
    yield* TestClock.adjust(step);
  }
  yield* Fiber.join(fiber);
  const last = lines.at(-1);
  const counts: unknown = Array.isArray(last) ? last[1] : undefined;
  return { counts, lines };
});

export const runMinute = runMinuteIn("250 millis");

/** Checks them now, whoever else has to wait. */
export const checkNow = Effect.fnUntraced(function* (
  ...names: ReadonlyArray<string>
) {
  yield* turnChecksOn();
  yield* makeDue(...names);
  return (yield* runMinute).counts;
});

export const planChecks = HiscoreChecks.use(({ plan }) => plan);

export const openProfile = Effect.fnUntraced(function* (username: string) {
  const hiscoreChecks = yield* HiscoreChecks;
  yield* asRequest(hiscoreChecks.request(username));
});

interface CheckRow {
  readonly username: string;
  /** Null when they have no turn. */
  readonly daysUntilNext: number | null;
  readonly isOnHold: boolean;
  readonly misses: number;
  readonly raisedFrom: string | null;
  readonly activityIds: ReadonlyArray<string>;
  readonly isChecked: boolean;
  readonly isConfirmed: boolean;
  readonly hasGained: boolean;
}

const checkRows = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  return yield* sql<CheckRow>`
    select
      username,
      case when isfinite(next_check_at)
        then round(extract(epoch from next_check_at - now()) / 86400, 1)::float8
      end as days_until_next,
      next_check_at is not distinct from 'infinity' as is_on_hold,
      misses::int,
      raised_from::text,
      activity_ids,
      checked_at is not null as is_checked,
      confirmed_at is not null as is_confirmed,
      gained_at is not null as has_gained
    from hiscore_checks join accounts on accounts.id = account_id
    order by username
  `;
});

export const checkRowOf = (username: string) =>
  Effect.map(checkRows, (rows) =>
    rows.find((row) => row.username === username),
  );

/** Who has a turn, sorted by name. */
export const whoHasATurn = Effect.map(checkRows, (rows) =>
  rows.flatMap(({ username, daysUntilNext }) =>
    daysUntilNext === null ? [] : [username],
  ),
);

/** Who has to sync first, sorted by name. */
export const whoIsOnHold = Effect.map(checkRows, (rows) =>
  rows.flatMap(({ username, isOnHold }) => (isOnHold ? [username] : [])),
);

/** Everything about a player that a check can change. */
export const savedPlayer = Effect.fnUntraced(function* (username: string) {
  const sql = yield* SqlClient.SqlClient;
  const id = accountIdOf(username);
  const [player] = yield* sql<{
    readonly xp: ReadonlyArray<number | null>;
    readonly totalsDay: string;
    readonly updatedAt: string;
    readonly forceResync: boolean;
    readonly kills: Numbers | null;
    readonly pluginKills: Numbers | null;
    readonly events: ReadonlyArray<{ type: string; data: object }>;
    readonly clanEvents: number;
    readonly history: ReadonlyArray<{
      month: string;
      days: ReadonlyArray<number>;
      metrics: ReadonlyArray<number>;
      totals: ReadonlyArray<number>;
    }>;
  }>`
    select
      (select xp from player_skills where account_id = ${id}),
      totals_day::text,
      updated_at::text,
      force_resync,
      (select highest_kill_counts from boss_records where account_id = ${id}) as kills,
      (select kill_counts from boss_records where account_id = ${id}) as plugin_kills,
      (
        select coalesce(json_agg(json_build_object('type', type, 'data', data) order by type, data::text), '[]')
        from activities where account_id = ${id}
      ) as events,
      (
        select count(*)::int from clan_activities
        join activities on activities.id = activity_id where account_id = ${id}
      ) as clan_events,
      (
        select coalesce(json_agg(json_build_object(
          'month', month, 'days', days, 'metrics', metrics, 'totals', totals
        ) order by month), '[]')
        from player_history where account_id = ${id}
      ) as history
    from accounts where id = ${id}
  `;
  if (!player) return yield* Effect.die("No such player");
  const { xp, ...rest } = player;
  return { ...rest, xp, attack: xp[0], mining: xp[2] };
});
