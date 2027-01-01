import { env } from "cloudflare:workers";
import { Effect } from "effect";

import * as App from "../../app.ts";
import { PER_MINUTE_KEY } from "../../hiscores/checks-per-minute.ts";
import { hiscoresOf, idOf, makeUpPlayers } from "./players.ts";

/** Who plays with the name that they wait for in the admin. */
const PLAYS_AS: Readonly<Record<string, string>> = {
  "Ex Free": "Ex Ultimate",
  "Ex New": "Ex Maxed",
};

/** Nothing that the API asks leaves this computer. */
globalThis.fetch = (input, init) => {
  const { hostname, searchParams } = new URL(new Request(input, init).url);
  const isHiscores = hostname.endsWith("runescape.com");
  const name = searchParams.get("player") ?? "";
  const entry = isHiscores && hiscoresOf(PLAYS_AS[name] ?? name);
  return Promise.resolve(
    entry ? Response.json(entry) : new Response(null, { status: 404 }),
  );
};

/** For the admin's `pnpm dev`. */
export { AdminRpc } from "../../main.ts";

const app = App.make(env);

const local = App.make(env, {
  players: [{ what: "Making up players", run: Effect.orDie(makeUpPlayers) }],
});

/** See `slow` and `fail` in apps/site/scripts/steps.ts. */
interface Rule {
  readonly path: string;
  readonly wait?: number;
  readonly status?: number;
}
let rules: ReadonlyArray<Rule> = [];

/** Like the links that the plugin opens. */
const logIn = async (
  { username, page }: { username: string; page: string },
  work: ExecutionContext,
) => {
  const response = await app.fetch(
    new Request("http://localhost/customize/link", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: idOf(username), page }),
    }),
    work,
  );
  const { url } = await response.json<{ url: string }>();
  const { pathname, hash } = new URL(url);
  return new Response(null, {
    status: 302,
    headers: { location: pathname + hash },
  });
};

/** The API of `pnpm dev`, with ways to make up players and to make it fail. */
export default {
  fetch: async (request, _env, work) => {
    const { pathname, search, searchParams } = new URL(request.url);
    if (pathname === "/local/players") {
      // No competition can start without it.
      await env.KV.put(PER_MINUTE_KEY, "60");
      await local.scheduled({ cron: "players" });
      await app.scheduled({ cron: "0 * * * *" });
      return new Response();
    }
    if (pathname === "/local/answers") {
      rules = await request.json();
      return new Response();
    }
    if (pathname === "/local/login") {
      const { as: username = "Example", page = "profile" } =
        Object.fromEntries(searchParams);
      return logIn({ username, page }, work);
    }
    const asked = decodeURIComponent(pathname + search);
    const rule = rules.find(({ path }) => asked.includes(path));
    if (rule?.wait) await scheduler.wait(rule.wait);
    return rule?.status
      ? new Response(null, { status: rule.status })
      : app.fetch(request, work);
  },
} satisfies ExportedHandler<Env>;
