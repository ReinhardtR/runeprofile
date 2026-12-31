import {
  Context,
  DateTime,
  type Duration,
  Effect,
  Layer,
  Ref,
  Schema,
  Semaphore,
} from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import type { Bundle } from "./bundle.ts";
import { Copies, type Tables } from "./copies.ts";
import { differences, errorsOf } from "./differences.ts";
import { NewIds } from "./new-ids.ts";
import * as Side from "./side.ts";
import type { Answer, Happened, Play, Request } from "./side.ts";
import type { StandIns } from "./sites.ts";

export interface Visit {
  readonly kind: string;
  readonly path: string;
  /** What isn't the same. */
  readonly different: ReadonlyArray<string>;
  /** What today's side did, to see that there was something to compare. */
  readonly did: {
    readonly statuses: ReadonlyArray<number>;
    readonly rows: number;
    readonly storage: number;
    readonly calls: number;
    readonly errors: ReadonlyArray<string>;
  };
  /** In milliseconds. */
  readonly before: number;
  readonly after: number;
}

/** Or how to make it from the last answer of the side that is asked. */
export type Path = string | ((previous: Answer) => string);

/** A play, or how to make it from the last answer of the side that gets it. */
type Next = Play | ((previous: Answer) => Play);

interface Options {
  /** What today's side has to answer. Otherwise a scenario tests nothing. */
  readonly status?: number | undefined;
  /** How many calls to other sites it has to make at least. */
  readonly calls?: number;
}

/** The API of today and the new one, each on its own copy of the same data. */
export class Twin extends Context.Service<
  Twin,
  {
    /** Asks both, notes what is different, and gives today's answer. */
    readonly get: (
      kind: string,
      path: Path,
      headers?: Request["headers"],
    ) => Effect.Effect<Answer>;
    /** Sends both something that can change things, or runs a cron trigger. */
    readonly send: (
      kind: string,
      next: Next,
      options?: Options,
    ) => Effect.Effect<Answer>;
    /**
     * Sends requests of one player that are handled at the same time: each has
     * read everything before the first gets to save.
     */
    readonly sendTogether: (
      kind: string,
      accountId: string,
      requests: ReadonlyArray<Request>,
      options?: Options,
    ) => Effect.Effect<ReadonlyArray<Answer>>;
    /** Moves the clock of both, and forgets what expired meanwhile. */
    readonly later: (time: Duration.Input) => Effect.Effect<void>;
    readonly now: Effect.Effect<DateTime.Utc>;
    /** Lets other sites answer something else from now on. */
    readonly changeSites: (stands: Partial<StandIns>) => Effect.Effect<void>;
    /** Changes the data of both without comparing it. */
    readonly arrange: <A, E>(
      change: (sql: SqlClient.SqlClient) => Effect.Effect<A, E>,
    ) => Effect.Effect<void>;
    readonly putKv: (key: string, value: string) => Effect.Effect<void>;
    readonly putFile: Side.Side["putFile"];
    readonly visits: ReadonlyArray<Visit>;
  }
>()("runeprofile/Twin") {}

/** Everyone is someone else, so nobody runs into a rate limit. */
export const visitor = (n: number) =>
  `10.${(n >> 16) & 255}.${(n >> 8) & 255}.${n & 255}`;

/** Like a browser, which only sends back what it was given. */
const keepCookies = (jar: Map<string, string>, { headers }: Answer) => {
  for (const line of headers["set-cookie"]?.split("\n") ?? []) {
    const [, name = "", value = ""] = /^([^=]+)=([^;]*)/.exec(line) ?? [];
    if (value === "") jar.delete(name);
    else jar.set(name, value);
  }
};

export const NOTHING: Answer = { status: 0, headers: {}, body: null };

const Newest = Schema.Struct({ day: Schema.String });
/** Noon on the day after the last player was seen. */
const START = "12:00:00.123456+00";

/**
 * Starts both sides for one scenario. `SqlClient` reads what today's side has:
 * to change something, there is `arrange`.
 */
export const layer = (sides: {
  readonly before: Bundle;
  readonly after: Bundle;
  readonly beforeTables: Tables;
  readonly afterTables: Tables;
}) =>
  Layer.effectContext(
    Effect.gen(function* () {
      const copies = yield* Copies;
      const start = Effect.fnUntraced(function* (
        bundle: Bundle,
        tables: Tables,
      ) {
        const copy = yield* copies.make(tables, `2000-01-01 ${START}`);
        return yield* Side.make(bundle, copy);
      });
      const [before, after] = yield* Effect.all(
        [
          start(sides.before, sides.beforeTables),
          start(sides.after, sides.afterTables),
        ],
        { concurrency: 2 },
      );
      const both = <A, E, R>(
        use: (side: Side.Side) => Effect.Effect<A, E, R>,
      ) => Effect.all([use(before), use(after)], { concurrency: 2 });

      const { sql } = before.copy;
      const { day } = yield* SqlSchema.findOne({
        Request: Schema.Void,
        Result: Newest,
        execute: () =>
          sql`select (max(updated_at)::date + 1)::text as day from accounts`,
      })(undefined);
      const clock = yield* Ref.make(
        DateTime.makeUnsafe(`${day}T12:00:00.123Z`),
      );
      const jumps = yield* Ref.make(0);
      const visitors = yield* Ref.make(0);
      const ids = yield* Ref.make(0);
      const newIds = new NewIds();
      const visits: Array<Visit> = [];
      const alone = yield* Semaphore.make(1);

      const setTime = Effect.gen(function* () {
        const time = DateTime.formatIso(yield* Ref.get(clock));
        // The worker's clock has no microseconds, and what it loses matters.
        const precise = time.replace("Z", "456+00").replace("T", " ");
        yield* both(({ copy }) => copy.setTime(precise));
      });
      yield* setTime;

      const expiries = {
        before: new Map<string, number>(),
        after: new Map<string, number>(),
      };
      const forgetExpired = Effect.gen(function* () {
        const now = (yield* Ref.get(clock)).epochMilliseconds;
        for (const [side, all] of [
          [before, expiries.before],
          [after, expiries.after],
        ] as const) {
          const expired = [...all].filter(([, time]) => time <= now);
          yield* side.forget(expired.map(([key]) => key));
          expired.forEach(([key]) => all.delete(key));
        }
      });
      const noteExpiries = (
        all: Map<string, number>,
        { notes }: Happened,
        now: number,
      ) => {
        for (const note of notes) {
          if (note.kind === "kv delete") all.delete(note.key);
          if (note.kind !== "kv put") continue;
          if (note.seconds === null) all.delete(note.key);
          else all.set(note.key, now + note.seconds * 1000);
        }
      };

      const move = Effect.fnUntraced(function* (time: Duration.Input) {
        yield* Ref.update(clock, DateTime.addDuration(time));
        yield* setTime;
        yield* forgetExpired;
      });

      /** Nothing may change without a request that is compared. */
      const checkQuiet = Effect.gen(function* () {
        const changes = yield* both(({ copy }) => copy.changes);
        if (changes.flat().length > 0) {
          return yield* Effect.die(
            "Rows changed outside a step: use `arrange`",
          );
        }
      });

      const last = { before: NOTHING, after: NOTHING };
      const cookies = {
        before: new Map<string, string>(),
        after: new Map<string, string>(),
      };
      const step = Effect.fnUntraced(
        function* (
          kind: string,
          plays: (previous: Answer) => ReadonlyArray<Play>,
          options: Options & {
            readonly togetherFor?: string;
            readonly inTurn?: boolean;
          },
        ) {
          const now = (yield* Ref.get(clock)).epochMilliseconds;
          const told = {
            now,
            ids: yield* Ref.get(ids),
            caching: String(yield* Ref.get(jumps)),
          };
          const from = visitor(yield* Ref.updateAndGet(visitors, (n) => n + 1));
          const fill =
            (jar: Map<string, string>) =>
            (play: Play): Play =>
              "cron" in play
                ? play
                : {
                    ...play,
                    headers: {
                      "cf-connecting-ip": from,
                      ...(jar.size > 0 && {
                        cookie: [...jar]
                          .map((pair) => pair.join("="))
                          .join("; "),
                      }),
                      ...play.headers,
                    },
                  };
          const own = {
            before: plays(last.before).map(fill(cookies.before)),
            after: plays(last.after).map(fill(cookies.after)),
          };
          // One after the other when their times are compared.
          const [one, other] = yield* Effect.all(
            [
              before.play(own.before, told, options.togetherFor),
              after.play(own.after, told, options.togetherFor),
            ],
            { concurrency: options.inTurn ? 1 : 2 },
          );
          yield* Ref.set(ids, Math.max(one.ids, other.ids));
          noteExpiries(expiries.before, one, now);
          noteExpiries(expiries.after, other, now);
          one.answers.forEach((answer) => keepCookies(cookies.before, answer));
          other.answers.forEach((answer) => keepCookies(cookies.after, answer));
          last.before = one.answers.at(-1) ?? NOTHING;
          last.after = other.answers.at(-1) ?? NOTHING;

          const statuses = one.answers.map(({ status }) => status);
          const { status = null, calls = 0 } = options;
          const unexpected = [
            ...(status !== null && statuses.some((got) => got !== status)
              ? [`scenario: expected ${status}, got ${statuses.join()}`]
              : []),
            ...(one.calls.length < calls
              ? [`scenario: expected ${calls} calls, got ${one.calls.length}`]
              : []),
          ];
          const [first] = own.before;
          visits.push({
            kind,
            path:
              first === undefined
                ? ""
                : "cron" in first
                  ? first.cron
                  : `${first.method} ${first.path}`,
            different: [
              ...unexpected,
              ...differences(one, other, newIds, {
                isTogether: options.togetherFor !== undefined,
              }),
            ],
            did: {
              statuses,
              rows: one.changes.length,
              storage: one.notes.filter(({ kind }) => /^(kv|file)/.test(kind))
                .length,
              calls: one.calls.length,
              errors: errorsOf(one),
            },
            before: one.milliseconds,
            after: other.milliseconds,
          });
          return one.answers;
        },
        (played) => alone.withPermit(played),
      );

      const twin = Twin.of({
        visits,
        get: Effect.fn("Twin.get")(function* (kind, path, headers = {}) {
          const answers = yield* step(
            kind,
            (previous) => [
              {
                method: "GET",
                path: typeof path === "string" ? path : path(previous),
                headers,
              },
            ],
            { inTurn: true },
          );
          return answers[0] ?? NOTHING;
        }),
        send: Effect.fn("Twin.send")(function* (kind, next, options = {}) {
          yield* move("1 second");
          yield* checkQuiet;
          const answers = yield* step(
            kind,
            (previous) => [typeof next === "function" ? next(previous) : next],
            { status: "cron" in next ? 204 : 200, ...options },
          );
          return answers[0] ?? NOTHING;
        }),
        sendTogether: Effect.fn("Twin.sendTogether")(function* (
          kind,
          accountId,
          requests,
          options = {},
        ) {
          yield* move("1 second");
          yield* checkQuiet;
          return yield* step(kind, () => requests, {
            status: 200,
            ...options,
            togetherFor: accountId,
          });
        }),
        later: Effect.fn("Twin.later")(function* (time) {
          yield* Ref.update(jumps, (n) => n + 1);
          yield* move(time);
        }),
        now: Ref.get(clock),
        changeSites: (stands) =>
          Effect.asVoid(both(({ sites }) => sites.change(stands))),
        arrange: (change) =>
          both(({ copy }) =>
            Effect.andThen(change(copy.sql), copy.changes),
          ).pipe(Effect.asVoid, Effect.orDie),
        putKv: (key, value) =>
          Effect.asVoid(both((side) => side.putKv(key, value))),
        putFile: (...file) =>
          Effect.asVoid(both((side) => side.putFile(...file))),
      });
      return Context.make(Twin, twin).pipe(
        Context.add(SqlClient.SqlClient, sql),
      );
    }).pipe(Effect.orDie),
  );
