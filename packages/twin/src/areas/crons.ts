import { Effect } from "effect";
import { SqlClient } from "effect/sql";

import type { Area } from "../area.ts";
import * as Player from "../player.ts";
import { DEFAULTS, PATREON, type Reply, type Stand, patron } from "../sites.ts";
import { Twin } from "../twin.ts";

const DAILY = { cron: "15 4 * * *" };
const HOURLY = { cron: "0 * * * *" };
const EACH_MINUTE = { cron: "* * * * *" };

const leaderboards = Effect.gen(function* () {
  const twin = yield* Twin;
  yield* twin.send("hourly", HOURLY);
  yield* twin.get("event", "/metrics/event-leaderboards");
  yield* twin.later("1 hour");
  yield* twin.send("hourly", HOURLY);
});

const daily = Effect.gen(function* () {
  const twin = yield* Twin;
  const sql = yield* SqlClient.SqlClient;
  const connected = yield* Player.find(
    sql`a.id in (select account_id from supporters)`,
    3,
  );
  const [one, two, three] = connected;
  if (!one || !two || !three) return yield* Effect.die("Too few supporters");
  // Nobody else has a Patreon here, so this decides who loses something.
  yield* twin.arrange(
    (sql) => sql`
      update supporters set
        patreon_user_id = case when account_id in ${sql.in(connected.map(({ id }) => id))}
          then 'patron ' || account_id end,
        patreon_tier = case account_id
          when ${one.id} then 'supporter' when ${two.id} then 'clan' end
    `,
  );
  yield* twin.arrange(
    (sql) => sql`
      insert into profile_tokens (token_hash, kind, account_id, expires_at) values
        ('old', 'session', ${one.id}, twin.now() - interval '1 day'),
        ('good', 'session', ${one.id}, twin.now() + interval '1 day')
    `,
  );
  // One and two swap what they pay, three starts.
  const members = [
    patron(`patron ${one.id}`, [PATREON.clanTier]),
    patron(`patron ${two.id}`, []),
    patron(`patron ${three.id}`, [PATREON.supporterTier]),
  ];
  const patreon: typeof DEFAULTS.patreon = (question) =>
    question.path.endsWith("/members")
      ? question.query.has("page[cursor]")
        ? {
            body: {
              data: members.slice(2),
              meta: { pagination: { total: 3 } },
            },
          }
        : {
            body: {
              data: members.slice(0, 2),
              meta: { pagination: { total: 3, cursors: { next: "more" } } },
            },
          }
      : DEFAULTS.patreon(question);
  yield* twin.change({ patreon });
  yield* twin.send("daily", DAILY);
  yield* twin.later("1 day");
  yield* twin.send("daily, nothing new", DAILY);
  yield* twin.change({ patreon: () => ({ status: 500, body: "" }) });
  yield* twin.send("daily, Patreon down", DAILY);
});

/** Nobody may lose anything when we don't know what they pay. */
const patreonTrouble = Effect.gen(function* () {
  const twin = yield* Twin;
  const sql = yield* SqlClient.SqlClient;
  const [one, two] = yield* Player.find(sql`true`, 2);
  if (!one || !two) return yield* Effect.die("Too few players");
  yield* twin.arrange((sql) => sql`delete from supporters`);
  yield* twin.arrange(
    (sql) => sql`
      insert into supporters (account_id, patreon_user_id, patreon_tier) values
        (${one.id}, 'one', 'supporter'), (${two.id}, 'one', 'clan')
    `,
  );
  const members =
    (reply: Reply): Stand =>
    (question) =>
      question.path.endsWith("/members") ? reply : DEFAULTS.patreon(question);
  const list = (data: ReadonlyArray<unknown>, pagination = {}) => ({
    body: {
      data,
      meta: { pagination: { total: data.length, ...pagination } },
    },
  });

  const troubles: ReadonlyArray<readonly [string, Stand]> = [
    ["leaves someone out", members(list([], { total: 1, cursors: null }))],
    [
      "stops halfway",
      (question) =>
        question.query.has("page[cursor]")
          ? { status: 502, body: "" }
          : members(list([], { cursors: { next: "more" } }))(question),
    ],
    ["sends a page", members({ body: "<html></html>" })],
    ["sends something else", members({ body: {} })],
    [
      "doesn't know our tiers",
      (question) =>
        /campaigns\/\d+$/.test(question.path)
          ? { body: { data: { relationships: { tiers: { data: [] } } } } }
          : DEFAULTS.patreon(question),
    ],
  ];
  for (const [what, patreon] of troubles) {
    yield* twin.change({ patreon });
    yield* twin.send(`daily, Patreon ${what}`, DAILY);
    yield* twin.later("1 day");
  }

  // The saved token is refused, so the one in our settings has to do.
  yield* twin.change({
    patreon: (question) =>
      question.path.endsWith("/token") &&
      JSON.stringify(question.body).includes("refresh_token=refresh")
        ? { status: 401, body: "" }
        : members(list([patron("one", [PATREON.supporterTier])]))(question),
  });
  yield* twin.send("daily, a token that is refused", DAILY);
  yield* twin.later("1 day");
  const deleted = patron("gone", []);
  yield* twin.change({
    patreon: members(
      list([
        {
          ...deleted,
          relationships: { ...deleted.relationships, user: { data: null } },
        },
        patron("two", [PATREON.clanTier]),
      ]),
    ),
  });
  yield* twin.send("daily, someone who left", DAILY);
});

/** Someone waits for the name of a player who doesn't come back. */
const names = Effect.gen(function* () {
  const twin = yield* Twin;
  const sql = yield* SqlClient.SqlClient;
  const [holder, claimant] = yield* Player.find(sql`a.account_type = 0`, 2);
  if (!holder || !claimant) return yield* Effect.die("Too few players");
  yield* twin.arrange(
    (sql) => sql`
      update accounts set updated_at = twin.now()
      where id in ${sql.in([holder.id, claimant.id])}
    `,
  );
  yield* twin.send(
    "sync, a taken name",
    Player.send({ ...Player.syncOf(claimant), username: holder.username }),
  );
  yield* twin.send("daily, too soon", DAILY);
  yield* twin.later("40 days");
  yield* twin.send("daily, long after", DAILY);
  yield* twin.get(
    "profile",
    `/profiles/${encodeURIComponent(holder.username)}`,
  );
});

const hiscores = Effect.gen(function* () {
  const twin = yield* Twin;
  const sql = yield* SqlClient.SqlClient;
  const people = yield* Player.find(
    sql`a.account_type = 0 and exists (
      select 1 from discord_watches w where w.target_id = lower(a.clan_name)
    )`,
    4,
  );
  const [gains, same, isSomeoneElse] = people;
  if (!gains || !same || !isSomeoneElse) {
    return yield* Effect.die("Too few players");
  }
  // The old code looks at Patreon and plans at the same time, and who pays
  // decides who is planned.
  yield* twin.arrange(
    (sql) => sql`update supporters set patreon_user_id = null`,
  );
  yield* twin.send("off", EACH_MINUTE);
  yield* twin.putKv("hiscore-checks-per-minute", "240");
  yield* twin.send("daily, plans", DAILY);

  yield* twin.arrange((sql) => sql`delete from hiscore_checks`);
  yield* twin.later("2 days");
  yield* twin.arrange(
    (sql) => sql`
      insert into hiscore_checks (account_id, next_check_at)
      select id, twin.now() - (row_number() over (order by id)) * interval '1 minute'
      from accounts where id in ${sql.in(people.map(({ id }) => id))}
    `,
  );
  const answers = new Map([
    [
      gains.username,
      Player.onHiscores(Player.withProgress(Player.syncOf(gains)).skills, {
        Zulrah: 90_000,
      }),
    ],
    [same.username, Player.onHiscores(Player.syncOf(same).skills)],
    [isSomeoneElse.username, Player.onHiscores({ Attack: 5 })],
  ]);
  const answer: typeof DEFAULTS.hiscores = (question) =>
    answers.get(question.query.get("player") ?? "")?.(question) ?? {
      status: 404,
      body: "",
    };
  yield* twin.change({ hiscores: answer });
  yield* twin.send("each minute", EACH_MINUTE);
  yield* twin.later("1 minute");
  yield* twin.send("each minute, who was missing", EACH_MINUTE);
  yield* twin.get("profile", `/profiles/${encodeURIComponent(gains.username)}`);

  // The plugin hears of it later, with fewer than the hiscores said.
  yield* twin.send("sync, behind", Player.send(Player.syncOf(gains)));
  yield* twin.send(
    "sync, caught up",
    Player.send(Player.withProgress(Player.syncOf(gains))),
  );

  yield* twin.arrange(
    (sql) => sql`update hiscore_checks set next_check_at = twin.now()`,
  );
  yield* twin.change({ hiscores: () => ({ status: 503, body: "" }) });
  yield* twin.later("2 days");
  yield* twin.send("each minute, hiscores down", EACH_MINUTE);
  yield* twin.send("each minute, paused", EACH_MINUTE);
  yield* twin.change({ hiscores: answer });
  yield* twin.later("1 hour");
  yield* twin.send("each minute, back", EACH_MINUTE);
});

const opened = Effect.gen(function* () {
  const twin = yield* Twin;
  const { username } = yield* Player.findQuiet;
  yield* twin.putKv("hiscore-checks-per-minute", "60");
  yield* twin.later("2 days");
  yield* twin.send("a profile is opened", {
    method: "GET",
    path: `/profiles/${encodeURIComponent(username)}`,
  });
});

export const crons: Area = {
  "the event's leaderboards": leaderboards,
  "supporters and sessions": daily,
  "supporters when Patreon has trouble": patreonTrouble,
  "names that people wait for": names,
  "checking the hiscores": hiscores,
  "asking for a check": opened,
};
