import { Effect } from "effect";

import type { Area } from "../area.ts";
import * as Player from "../player.ts";
import { signLikePatreon } from "../secrets.ts";
import type { Request } from "../side.ts";
import { PATREON, patron } from "../sites.ts";
import { Twin } from "../twin.ts";

const PATRON = "twin-patron";
const { supporterTier, clanTier } = PATREON;

const news = (
  event: string,
  userId: string,
  tiers: ReadonlyArray<string>,
): Request & { readonly body: string } => {
  const body = JSON.stringify({ data: patron(userId, tiers) });
  return {
    method: "POST",
    path: "/patreon/webhook",
    headers: signLikePatreon(body, event),
    body,
  };
};

const webhook = Effect.gen(function* () {
  const twin = yield* Twin;
  const player = yield* Player.findWatched;
  const profile = `/profiles/${encodeURIComponent(player.username)}`;
  yield* twin.send(
    "someone we don't know",
    news("members:pledge:create", "someone-else", [supporterTier]),
  );
  yield* twin.arrange(
    (sql) => sql`
      insert into supporters (account_id, patreon_user_id, patreon_tier)
      values (${player.id}, ${PATRON}, null)
      on conflict (account_id) do update set patreon_user_id = ${PATRON}
    `,
  );
  yield* twin.send(
    "new member",
    news("members:pledge:create", PATRON, [supporterTier]),
  );
  yield* twin.get("profile", profile);
  yield* twin.send("other tier", news("members:update", PATRON, [clanTier]));
  yield* twin.send("the same", news("members:update", PATRON, [clanTier]));
  yield* twin.send("no tier", news("members:pledge:delete", PATRON, []));
  yield* twin.send("back", news("members:pledge:update", PATRON, [clanTier]));
  yield* twin.send("gone", news("members:delete", PATRON, [clanTier]));
  yield* twin.send("something else", news("posts:publish", PATRON, []));
  yield* twin.later("2 minutes");
  yield* twin.get("profile", profile);
});

const notFromPatreon = Effect.gen(function* () {
  const twin = yield* Twin;
  const real = news("members:update", PATRON, [clanTier]);
  yield* twin.send("unsigned", { ...real, headers: {} }, { status: 401 });
  yield* twin.send(
    "changed on the way",
    { ...real, body: `${real.body} ` },
    { status: 401 },
  );
});

export const patreon: Area = {
  "a membership from start to end": webhook,
  "not from Patreon": notFromPatreon,
};
