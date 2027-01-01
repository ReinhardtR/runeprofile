import { Context, Effect, Layer } from "effect";
import { Redacted } from "effect";
import { SqlClient } from "effect/sql";
import { vi } from "vitest";

import { Database } from "@runeprofile/database";
import { Postgres } from "@runeprofile/database/testing";

import * as App from "../../app.ts";
import {
  describeAnswer,
  describeChanges,
  describeError,
  tidy,
} from "./describe.ts";
import { ID, seed } from "./seed.ts";
import * as World from "./world.ts";

export interface Call {
  readonly method: string;
  readonly path: string;
  readonly headers?: Record<string, string>;
  readonly body?: string | FormData;
  /** Asks the API of the Discord bot that everyone uses. */
  readonly isOfPublicBot?: boolean;
  /** Asks one that Patreon isn't set up for. */
  readonly isWithoutPatreon?: boolean;
}

/** Runs the jobs of a cron. */
export interface Cron {
  readonly cron: string;
}

/** Removes everything in a table. */
export interface Empty {
  readonly table: "supporters" | "clan_looks" | "clans";
}

/** The JSON of the answer before it. */
type Previous = { readonly [field: string]: unknown };

/** A request, or something that has to happen first. */
export type Step = Call | Cron | Empty | ((previous: Previous) => Call | void);

export const get = (
  path: string,
  headers: Record<string, string> = {},
): Call => ({
  method: "GET",
  path,
  headers,
});

export const del = (path: string): Call => ({ method: "DELETE", path });

export const post = (path: string, body: unknown): Call => ({
  method: "POST",
  path,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

const PUBLIC_BOT = "1265357157176705034";
export const postForm = (
  path: string,
  fields: Readonly<Record<string, string | File>>,
): Call => {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.set(name, value);
  return { method: "POST", path, body };
};

const LINE = "-".repeat(80);

/**
 * Runs requests on the whole API and writes down what they do: the answer, what
 * changed in the database and storage, and the calls to other sites.
 */
export class Recorder extends Context.Service<
  Recorder,
  {
    /** Runs the steps on a fresh database and describes all that happened. */
    readonly play: (steps: ReadonlyArray<Step>) => Effect.Effect<string>;
    /** Requests answered with an account id. Has to stay empty. */
    readonly leaks: ReadonlyArray<string>;
  }
>()("runeprofile/Recorder") {
  static readonly layer = Layer.unwrap(
    Effect.gen(function* () {
      const url = yield* Postgres.url;
      return Layer.effect(Recorder, make(url)).pipe(
        Layer.provide(Database.layer(Redacted.make(url))),
      );
    }),
  );
}

const make = Effect.fnUntraced(function* (url: string) {
  const sql = yield* SqlClient.SqlClient;
  const context = yield* Effect.context<SqlClient.SqlClient>();
  World.standIn();
  const app = App.make(World.envOf(url));
  const appOfPublicBot = App.make(
    World.envOf(url, { DISCORD_APPLICATION_ID: PUBLIC_BOT }),
  );
  const appWithoutPatreon = App.make(
    World.envOf(url, { PATREON_CLIENT_ID: "" }),
  );
  const appFor = ({ isOfPublicBot, isWithoutPatreon }: Call) => {
    if (isOfPublicBot) return appOfPublicBot;
    return isWithoutPatreon ? appWithoutPatreon : app;
  };
  const leaks: Array<string> = [];

  // Found by themselves, so a new table is recorded too.
  const tables = yield* sql<{
    readonly name: string;
    readonly key: ReadonlyArray<string>;
  }>`
    select
      c.relname::text as name,
      array_agg(a.attname::text order by a.attnum) as key
    from pg_index i
    join pg_class c on c.oid = i.indrelid
    join pg_attribute a on a.attrelid = c.oid and a.attnum = any(i.indkey)
    where i.indisprimary and c.relnamespace = 'public'::regnamespace
      and c.relname not like 'effect%'
    group by c.relname order by c.relname
  `;

  const startOver = Effect.gen(function* () {
    World.startOver();
    const names = sql.csv(tables.map(({ name }) => sql`${sql(name)}`));
    yield* sql`truncate ${names} restart identity cascade`;
    yield* seed;
    // For the row estimates in /metrics.
    yield* sql`analyze accounts, activities`;
  });

  const readDatabase = Effect.map(
    Effect.forEach(
      tables,
      ({ name, key }) =>
        sql<{ readonly id: string; readonly row: Record<string, unknown> }>`
        select
          concat_ws(' ', ${name}::text, ${sql.csv(key.map((column) => sql`${sql(column)}`))}) as id,
          to_jsonb(${sql(name)}) - ${key}::text[] as row
        from ${sql(name)}
      `,
    ),
    (rows) => new Map(rows.flat().map(({ id, row }) => [id, row])),
  );

  const send = Effect.fnUntraced(function* (call: Call) {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const before = yield* readDatabase;

    const background: Array<Promise<unknown>> = [];
    const response = yield* Effect.promise(() =>
      appFor(call).fetch(
        new Request(`https://api.runeprofile.com${call.path}`, {
          ...call,
          headers: {
            "cf-connecting-ip": "192.0.2.1",
            ...World.cookieHeader(),
            ...call.headers,
          },
        }),
        { waitUntil: (work) => void background.push(work) },
      ),
    );
    World.keepCookies(response.headers);
    const bytes = new Uint8Array(
      yield* Effect.promise(() => response.arrayBuffer()),
    );
    yield* Effect.promise(() => Promise.all(background));

    // Cloudflare leaves this one out when it compresses the answer.
    const headers = [...response.headers].filter(
      ([name]) => name !== "content-length",
    );
    const text = new TextDecoder().decode(bytes);
    const all = JSON.stringify(headers) + text;
    if (Object.values(ID).some((id) => all.includes(id))) {
      leaks.push(`${call.method} ${call.path}`);
    }
    // Something that went wrong without the answer showing it.
    if (response.status < 400) {
      for (const args of errors.mock.calls) {
        World.note(`logged error ${args.map(describeError).join(" ")}`);
      }
    }
    errors.mockRestore();

    const isJson = response.headers.get("content-type")?.includes("json");
    return {
      previous: isJson && text ? JSON.parse(text) : {},
      text: [
        [
          `${call.method} ${call.path}`,
          response.status,
          ...headers.map(([name, value]) => `${name}: ${value}`),
        ].join("\n"),
        describeAnswer(response.headers, bytes),
        describeChanges(before, yield* readDatabase).join("\n"),
        World.takeNotes(),
      ]
        .filter(Boolean)
        .join("\n\n"),
    };
  });

  const runCron = Effect.fnUntraced(function* ({ cron }: Cron) {
    const before = yield* readDatabase;
    yield* Effect.promise(() => app.scheduled({ cron }));
    return [
      `CRON ${cron}`,
      describeChanges(before, yield* readDatabase).join("\n"),
      World.takeNotes(),
    ]
      .filter(Boolean)
      .join("\n\n");
  });

  const play = Effect.fnUntraced(function* (steps: ReadonlyArray<Step>) {
    yield* startOver;
    const texts: Array<string> = [];
    let previous: Previous = {};
    for (const step of steps) {
      const call = typeof step === "function" ? step(previous) : step;
      if (!call) continue;
      if ("table" in call) {
        yield* sql`delete from ${sql(call.table)}`;
        continue;
      }
      if ("cron" in call) {
        texts.push(yield* runCron(call));
        continue;
      }
      const answer = yield* send(call);
      previous = answer.previous;
      texts.push(answer.text);
    }
    return `${tidy(texts.join(`\n\n${LINE}\n\n`))}\n`;
  });

  return Recorder.of({
    play: (steps) => play(steps).pipe(Effect.provide(context), Effect.orDie),
    leaks,
  });
});
