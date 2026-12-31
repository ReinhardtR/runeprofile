import { Effect } from "effect";
import { SqlClient } from "effect/sql";

import type { Area } from "../area.ts";
import * as Player from "../player.ts";
import { signLikePatreon } from "../secrets.ts";
import type { Request } from "../side.ts";
import { PATREON, PATRON_ID, patron } from "../sites.ts";
import { Twin } from "../twin.ts";

const { supporterTier, clanTier } = PATREON;

const eventOf = (
  type: string,
  userId: string,
  tiers: ReadonlyArray<string>,
): Request & { readonly body: string } => {
  const body = JSON.stringify({ data: patron(userId, tiers) });
  return {
    method: "POST",
    path: "/patreon/webhook",
    headers: signLikePatreon(body, type),
    body,
  };
};

const webhook = Effect.gen(function* () {
  const twin = yield* Twin;
  const player = yield* Player.findWatched;
  const profile = `/profiles/${encodeURIComponent(player.username)}`;
  yield* twin.send(
    "someone we don't know",
    eventOf("members:pledge:create", "someone-else", [supporterTier]),
  );
  yield* twin.arrange(
    (sql) => sql`
      insert into supporters (account_id, patreon_user_id, patreon_tier)
      values (${player.id}, ${PATRON_ID}, null)
      on conflict (account_id) do update set patreon_user_id = ${PATRON_ID}
    `,
  );
  yield* twin.send(
    "new member",
    eventOf("members:pledge:create", PATRON_ID, [supporterTier]),
  );
  yield* twin.get("profile", profile);
  yield* twin.send(
    "other tier",
    eventOf("members:update", PATRON_ID, [clanTier]),
  );
  yield* twin.send(
    "the same",
    eventOf("members:update", PATRON_ID, [clanTier]),
  );
  yield* twin.send("no tier", eventOf("members:pledge:delete", PATRON_ID, []));
  yield* twin.send(
    "back",
    eventOf("members:pledge:update", PATRON_ID, [clanTier]),
  );
  yield* twin.send("gone", eventOf("members:delete", PATRON_ID, [clanTier]));
  yield* twin.send("something else", eventOf("posts:publish", PATRON_ID, []));
  yield* twin.later("2 minutes");
  yield* twin.get("profile", profile);
});

const notFromPatreon = Effect.gen(function* () {
  const twin = yield* Twin;
  const real = eventOf("members:update", PATRON_ID, [clanTier]);
  yield* twin.send("unsigned", { ...real, headers: {} }, { status: 401 });
  yield* twin.send(
    "changed on the way",
    { ...real, body: `${real.body} ` },
    { status: 401 },
  );
});

/** Signed, whatever it says. */
const signed = (body: string, event = "members:update"): Request => ({
  method: "POST",
  path: "/patreon/webhook",
  headers: signLikePatreon(body, event),
  body,
});

const strange = Effect.gen(function* () {
  const twin = yield* Twin;
  const [one, two] = yield* Player.find((yield* SqlClient.SqlClient)`true`, 2);
  if (!one || !two) return yield* Effect.die("Too few players");
  yield* twin.arrange((sql) => sql`delete from supporters`);
  yield* twin.arrange(
    (sql) => sql`
      insert into supporters (account_id, patreon_user_id, patreon_tier) values
        (${one.id}, ${PATRON_ID}, 'supporter'), (${two.id}, ${PATRON_ID}, null)
    `,
  );
  yield* twin.send(
    "both tiers, on two profiles",
    eventOf("members:update", PATRON_ID, [supporterTier, clanTier]),
  );
  yield* twin.sendTogether("the same twice at once", one.id, [
    eventOf("members:pledge:create", PATRON_ID, [supporterTier]),
    eventOf("members:pledge:create", PATRON_ID, [supporterTier]),
  ]);
  yield* twin.send(
    "a tier that isn't ours",
    eventOf("members:update", PATRON_ID, ["1"]),
  );
  yield* twin.send("a new free member", eventOf("members:create", "new", []));

  const { relationships } = patron(PATRON_ID, [clanTier]);
  const send = (what: string, data: unknown, status = 200) =>
    twin.send(what, signed(JSON.stringify({ data }), "members:pledge:create"), {
      status,
    });
  // Each of someone else, as we only tell of a member once.
  const joining = (userId: string) => patron(userId, [clanTier]).relationships;
  yield* send("no attributes", { relationships: joining("one") });
  yield* send("no name", {
    attributes: { full_name: null },
    relationships: joining("two"),
  });
  yield* send("a name with a link", {
    attributes: { full_name: " [Free](https://evil.example) @everyone " },
    relationships: joining("three"),
  });
  yield* send("a deleted account", {
    relationships: { ...relationships, user: { data: null } },
  });
  yield* send("no relationships", {}, 500);
  yield* twin.send("not JSON", signed("{"), { status: 500 });
  yield* twin.send("nothing", signed(""), { status: 500 });

  const real = eventOf("members:update", PATRON_ID, [clanTier]);
  const signature = real.headers?.["x-patreon-signature"] ?? "";
  const event = { "x-patreon-event": "members:update" };
  yield* twin.send("no event", {
    ...real,
    headers: { "x-patreon-signature": signature },
  });
  for (const wrong of ["", "x", signature.slice(1), `${signature}00`]) {
    yield* twin.send(
      "a wrong signature",
      { ...real, headers: { ...event, "x-patreon-signature": wrong } },
      { status: 401 },
    );
  }
});

export const patreon: Area = {
  "a membership from start to end": webhook,
  "not from Patreon": notFromPatreon,
  "events that are strange": strange,
};
