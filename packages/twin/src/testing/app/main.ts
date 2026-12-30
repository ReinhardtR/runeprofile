import { env as imported } from "cloudflare:workers";
import { Effect, Redacted, identity } from "effect";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";
import { SqlClient, type SqlError } from "effect/sql";

import { Database } from "@runeprofile/database";

/** A small API that does all we compare, and one thing wrong when asked to. */
interface Env {
  readonly PLANTED: string;
  readonly HYPERDRIVE: Hyperdrive;
  readonly BUCKET: R2Bucket;
  readonly KV: KVNamespace;
  readonly LIMIT: RateLimit;
}

/** Taken when the app starts, as our real one does. */
const { LIMIT } = imported as Env;

const inDatabase = (
  env: Env,
  effect: Effect.Effect<unknown, SqlError.SqlError, SqlClient.SqlClient>,
) =>
  Effect.runPromise(
    effect.pipe(
      Effect.provide(
        Database.layer(Redacted.make(env.HYPERDRIVE.connectionString)),
      ),
      Effect.scoped,
    ),
  );

const call = (method: "POST" | "PUT" | "GET", url: string, body?: object) =>
  HttpClientRequest.make(method)(url, {
    headers: { authorization: "Bot token" },
  }).pipe(
    body === undefined
      ? identity
      : HttpClientRequest.bodyText(JSON.stringify(body), "application/json"),
    HttpClient.execute,
    Effect.provide(FetchHttpClient.layer),
    Effect.runPromise,
  );

const say = (content: string, method: "POST" | "PUT" = "POST") =>
  call(method, "https://discord.com/api/v10/channels/1/messages", { content });

const purge = () =>
  call("POST", "https://api.cloudflare.com/client/v4/zones/zone/purge_cache", {
    files: ["https://runeprofile.com/x"],
  });

const addPlayer = async (name: string, env: Env, ctx: ExecutionContext) => {
  const is = (planted: string) => env.PLANTED === planted;
  await LIMIT.limit({ key: is("another limit") ? "all" : name });

  // Whoever makes the ids first gets other ones, and that's fine.
  const make = () => crypto.randomUUID();
  const [id, activity] = is("ids the other way around")
    ? [make(), make()].reverse()
    : [make(), make()];

  await inDatabase(
    env,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const username = is("a changed column") ? name.toUpperCase() : name;
      yield* sql`insert into accounts (id, username, account_type) values (${id}, ${username}, 0)`;
      // Only what is left in the end counts.
      yield* sql`update accounts set account_type = 1 where id = ${id}`;
      yield* sql`update accounts set account_type = 0 where id = ${id}`;
      if (!is("a missing row")) {
        yield* sql`
          insert into activities (id, account_id, type, data)
          values (${activity}, ${id}, 'maxed', '{}')
        `;
      }
      if (is("a row too much")) {
        yield* sql`insert into name_changes (account_id, old_name, new_name) values (${id}, 'a', 'b')`;
      }
    }),
  );

  await env.KV.put(
    `player:${name}`,
    JSON.stringify({ id: is("an id of something else") ? activity : id }),
    is("a key that stays")
      ? {}
      : { expirationTtl: is("another expiry") ? 7200 : 3600 },
  );
  if (!is("a missing delete")) await env.KV.delete(`old:${name}`);
  await env.BUCKET.put(
    `models/${id}`,
    is("another file") ? "another model" : "model",
    {
      httpMetadata: { contentType: is("another file type") ? "a/c" : "a/b" },
    },
  );

  const announce = async () => {
    // Long after the answer.
    await scheduler.wait(300);
    const messages = [`${name} joined`, `See /activities/${activity}`];
    if (is("messages in another order")) messages.reverse();
    if (is("a double message")) messages.push(`${name} joined`);
    if (is("a missing message")) messages.pop();
    for (const message of messages) await say(message);
    if (is("an extra call")) await say("", "PUT");
    if (is("a site nobody expects")) await call("GET", "https://example.com/");
    if (!is("a missing purge")) await purge();
    if (is("an error in the log")) console.error("Oh no");
    if (is("work that fails")) throw new Error("Oh no");
  };
  ctx.waitUntil(announce());
  return id;
};

const readTime = async (env: Env) => {
  let time: unknown;
  await inDatabase(
    env,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const [row] = yield* sql`
        select now()::text as now, current_date::text as today
      `;
      time = row;
    }),
  );
  return time;
};

export default {
  fetch: async (request, env, ctx) => {
    const { pathname } = new URL(request.url);
    const name = pathname.slice(1);
    if (request.method === "POST") {
      const id = await addPlayer(name, env, ctx);
      const isOther = env.PLANTED === "another answer";
      return Response.json({ id, name: isOther ? "someone" : name });
    }
    if (name === "throws") throw new Error("Oh no");
    return Response.json({
      worker: new Date().toISOString(),
      database: await readTime(env),
      saved: await env.KV.get(`player:${name}`),
    });
  },
  scheduled: (_, env, ctx) => {
    ctx.waitUntil(env.KV.put("cron", String(Date.now())));
  },
} satisfies ExportedHandler<Env>;
