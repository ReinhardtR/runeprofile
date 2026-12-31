import { Effect } from "effect";
import { SqlClient } from "effect/sql";

import * as Player from "../player.ts";
import type { Answer, Request } from "../side.ts";
import { PATREON, PATRON_ID, type StandIn, patron } from "../sites.ts";
import { Twin } from "../twin.ts";
import {
  insertToken,
  logIn,
  sha,
  urlIn,
  withCookies,
} from "./customize-login.ts";

const { postRequest } = Player;

/** They don't support us yet. */
const findThree = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const [one, two, three] = yield* Player.find(
    sql`not exists (select 1 from supporters s where s.account_id = a.id)`,
    3,
  );
  if (!one || !two || !three) return yield* Effect.die("Too few players");
  return [one, two, three] as const;
});

export const connecting = Effect.gen(function* () {
  const twin = yield* Twin;
  const [one, two, three] = yield* findThree;
  const startLogin = (username: string) =>
    postRequest("/customize/patreon/start", { username });
  const finishLogin = (started: Answer) =>
    postRequest("/customize/patreon/finish", {
      code: "code",
      state: urlIn(started).searchParams.get("state"),
    });
  yield* twin.changeSites({
    patreon: ({ path }) => ({
      body: path.endsWith("/token")
        ? { access_token: "access" }
        : {
            data: { id: PATRON_ID },
            included: [patron(PATRON_ID, [PATREON.clanTier])],
          },
    }),
  });

  for (const { id, username } of [one, two, three]) {
    yield* logIn(id);
    yield* twin.send("start", startLogin(username));
    yield* twin.send("finish", finishLogin);
    if (id !== one.id) continue;
    // Free perks, so the Patreon can cover the page of the next one instead.
    yield* twin.arrange(
      (sql) => sql`
        update supporters
        set has_free_clan_perks = true, has_patreon_clan_page = true
        where account_id = ${one.id}
      `,
    );
    yield* twin.arrange(
      (sql) => sql`
        insert into clan_pages (account_id, clan_name)
        values (${two.id}, 'twin clan')
      `,
    );
  }
  yield* twin.send(
    "replace",
    postRequest("/customize/patreon/replace", {
      username: three.username,
      replace: one.username,
    }),
  );
  yield* twin.send(
    "disconnect",
    postRequest("/customize/patreon/disconnect", { username: three.username }),
  );
  yield* twin.send("start", startLogin(three.username));
  yield* twin.send(
    "finish, another state",
    postRequest("/customize/patreon/finish", { code: "code", state: "other" }),
    { status: 400 },
  );
  yield* twin.changeSites({ patreon: () => ({ status: 500, body: "" }) });
  yield* twin.send("start", startLogin(three.username));
  yield* twin.send("finish, Patreon down", finishLogin, { status: 500 });
});

export const troubles = Effect.gen(function* () {
  const twin = yield* Twin;
  const [one, two, three] = yield* findThree;
  /** As if they started before, as the session is known. */
  const sessions = new Map<string, string>();
  for (const { id } of [one, two, three]) {
    sessions.set(id, yield* insertToken(id, `session of ${id}`));
  }
  const finishLogin = ({ id }: { readonly id: string }): Request => {
    const session = sessions.get(id) ?? "";
    return withCookies(
      postRequest("/customize/patreon/finish", {
        code: "code",
        state: "state",
      }),
      { session, "patreon-state": `state.${sha(session)}` },
    );
  };
  const patreonSays = (
    identity: ReturnType<StandIn>,
    token: ReturnType<StandIn> = { body: { access_token: "access" } },
  ) =>
    twin.changeSites({
      patreon: ({ path }) => (path.endsWith("/token") ? token : identity),
    });
  const says = (included: ReadonlyArray<object>) => ({
    body: { data: { id: PATRON_ID }, included },
  });

  for (const [what, identity] of [
    ["is down", { status: 503, body: "" }],
    ["sends a page", { body: "<html></html>" }],
    ["sends something else", { body: { data: {} } }],
  ] as const) {
    yield* patreonSays(identity);
    yield* twin.send(`Patreon ${what}`, finishLogin(one), { status: 500 });
  }
  yield* patreonSays(says([]), { status: 401, body: { error: "invalid" } });
  yield* twin.send("a code that isn't right", finishLogin(one), {
    status: 500,
  });

  yield* patreonSays({ body: { data: { id: PATRON_ID } } });
  yield* twin.send("someone who isn't a member", finishLogin(one));
  yield* patreonSays(
    says([patron(PATRON_ID, ["1"]), { type: "tier", id: "1" }]),
  );
  yield* twin.send("a member of someone else", finishLogin(one));
  yield* patreonSays(says([patron(PATRON_ID, [PATREON.supporterTier])]));
  yield* twin.send("a supporter", finishLogin(one));
  yield* twin.send("a supporter, again", finishLogin(one));
  yield* patreonSays(
    says([patron(PATRON_ID, [PATREON.supporterTier, PATREON.clanTier])]),
  );
  yield* twin.sendTogether("two answers at once", two.id, [
    finishLogin(two),
    finishLogin(two),
  ]);

  yield* twin.send("a third profile", finishLogin(three));
  const session = sessions.get(three.id) ?? "";
  const { username } = three;
  const replace = (name: string) =>
    postRequest("/customize/patreon/replace", { username, replace: name });
  // From here on the cookie of the replace token comes from the answer.
  const choose = (name: string) =>
    twin.send(
      `replace ${name === one.username ? "the first" : "nobody"}`,
      ({ headers }) => {
        const cookie = /__Host-patreon-choice=([^;]+)/.exec(
          headers["set-cookie"] ?? "",
        )?.[1];
        return withCookies(replace(name), {
          session,
          ...(cookie !== undefined && { "patreon-choice": cookie }),
        });
      },
      { status: undefined },
    );
  yield* choose("Someone Else");
  yield* twin.send(
    "replace without the token",
    withCookies(replace(one.username), { session }),
    { status: 400 },
  );
  yield* twin.send(
    "replace with a token of our own",
    withCookies(replace(one.username), {
      session,
      "patreon-choice": `${PATRON_ID}.${sha(session)}.9999999999999.AAAA`,
    }),
    { status: 400 },
  );
  yield* twin.send("a third profile", finishLogin(three));
  yield* twin.later("16 minutes");
  yield* choose(one.username);
  yield* twin.send("a third profile", finishLogin(three));
  yield* choose(one.username);
  yield* twin.send("a profile that was replaced", finishLogin(one));
  yield* twin.send(
    "disconnect",
    withCookies(postRequest("/customize/patreon/disconnect", { username }), {
      session,
    }),
  );
  yield* twin.send(
    "disconnect again",
    withCookies(postRequest("/customize/patreon/disconnect", { username }), {
      session,
    }),
  );
});
