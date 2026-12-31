import { assert, describe, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { SqlClient } from "effect/sql";

import { insert } from "@runeprofile/database/testing";
import type { AccountId } from "@runeprofile/domain/account";
import { QUESTS, QuestState } from "@runeprofile/runescape/quests";
import { SKILLS } from "@runeprofile/runescape/skills";
import { isPlaceholderUsername } from "@runeprofile/runescape/usernames";

import { Activities } from "../activities/activities.ts";
import { BossRecords } from "../boss-records/boss-records.ts";
import { Clans } from "../clans/clans.ts";
import { Players } from "../players/players.ts";
import { asRequest } from "../testing/request.ts";
import { accountIdOf } from "../testing/rows.ts";
import { tagOf } from "../testing/tag-of.ts";
import { ME, TestLayer, World, sync } from "../testing/world.ts";
import { Bans } from "./bans.ts";

const onOwnDatabase = Effect.provide(TestLayer);
const OTHER = accountIdOf("other");

const CLAN = {
  clan: { name: "The Pax", rank: 1, icon: 1, title: "" },
  groupName: "Group",
};

const ban = Effect.fnUntraced(function* (
  accountId: AccountId = ME,
  { removesProfile = false } = {},
) {
  const bans = yield* Bans;
  yield* asRequest(bans.ban({ accountId, reason: "abuse", removesProfile }));
});

const unban = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`delete from bans where account_id = ${ME}`;
});

const accountOf = Effect.fnUntraced(function* (id: AccountId = ME) {
  const sql = yield* SqlClient.SqlClient;
  const [account] = yield* sql<{
    readonly username: string;
    readonly pendingUsername: string | null;
    readonly clanName: string | null;
    readonly groupName: string | null;
    readonly updatedAt: string;
  }>`
    select username, pending_username, clan_name, group_name, updated_at::text
    from accounts where id = ${id}
  `;
  return account;
});

const bansSaved = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  return yield* sql<{
    readonly username: string;
    readonly reason: string;
    readonly isAutomatic: boolean;
  }>`
    select username, reason, is_automatic from bans
  `;
});

describe("a banned player", () => {
  it.effect("is refused whatever the plugin sends", () =>
    Effect.gen(function* () {
      const players = yield* Players;
      const bossRecords = yield* BossRecords;
      const activities = yield* Activities;
      yield* sync();
      yield* ban();
      const refusals = yield* Effect.all([
        tagOf(sync()),
        tagOf(players.get(ME)),
        tagOf(players.setDefaultClogPage(ME, "Zulrah")),
        tagOf(
          bossRecords.report(ME, {
            killCounts: { zulrah: 1 },
            personalBests: {},
          }),
        ),
        tagOf(activities.report(ME, [])),
      ]);
      assert.deepStrictEqual([...new Set(refusals)], ["Banned"]);
      // Nobody else is.
      yield* sync({ id: OTHER, username: "Other" });
    }).pipe(onOwnDatabase),
  );

  it.effect("disappears, and is back after the first sync once unbanned", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const { files } = yield* World;
      const clans = yield* Clans;
      const feed = Effect.map(
        clans.activities("The Pax", { direction: "next", limit: 10 }),
        ({ rows }) => rows.length,
      );
      yield* sync({ ...CLAN, skills: { Attack: 0 } });
      yield* sync({ ...CLAN, skills: { Attack: 13_100_000 } });
      files.set("me", "model");
      yield* insert("profile_tokens", {
        accountId: ME,
        tokenHash: "x",
        kind: "session",
        expiresAt: "2100-01-01",
      });
      const before = yield* accountOf();
      const shown = yield* feed;
      assert.isAbove(shown, 0);

      yield* ban();
      const hidden = yield* Effect.flatMap(accountOf(), Effect.fromNullishOr);
      assert.isTrue(isPlaceholderUsername(hidden.username));
      assert.isNull(hidden.clanName);
      assert.isNull(hidden.groupName);
      assert.strictEqual(hidden.updatedAt, before?.updatedAt);
      assert.strictEqual(yield* feed, 0);
      assert.isFalse(files.has("me"));
      assert.deepStrictEqual(yield* sql`select from profile_tokens`, []);
      assert.strictEqual((yield* bansSaved)[0]?.username, "Me");

      yield* unban;
      yield* sync({ ...CLAN, skills: { Attack: 13_100_000 } });
      assert.deepInclude(yield* accountOf(), {
        username: "Me",
        clanName: "The Pax",
        groupName: "Group",
      });
      assert.strictEqual(yield* feed, shown);
      assert.strictEqual(files.get("me"), "model");
    }).pipe(onOwnDatabase),
  );

  it.effect("has their model back, also when KV is behind", () =>
    Effect.gen(function* () {
      const { files, kv } = yield* World;
      yield* sync();
      files.set("me", "model");
      const old = [...kv];
      yield* ban();
      yield* unban;
      for (const [key, value] of old) kv.set(key, value);
      yield* sync();
      assert.strictEqual((yield* accountOf())?.username, "Me");
      assert.strictEqual(files.get("me"), "model");
    }).pipe(onOwnDatabase),
  );

  it.effect("stays banned without a profile", () =>
    Effect.gen(function* () {
      const players = yield* Players;
      yield* sync();
      yield* ban();
      yield* asRequest(players.remove(ME));
      assert.strictEqual(yield* tagOf(sync()), "Banned");

      yield* sync({ id: OTHER, username: "Other" });
      yield* ban(OTHER, { removesProfile: true });
      assert.isUndefined(yield* accountOf(OTHER));
      assert.strictEqual(yield* tagOf(sync({ id: OTHER })), "Banned");
    }).pipe(onOwnDatabase),
  );

  it.effect("has a profile, or a name that we were given", () =>
    Effect.gen(function* () {
      assert.strictEqual(yield* tagOf(ban()), "AccountNotFound");
      assert.deepStrictEqual(yield* bansSaved, []);
    }).pipe(onOwnDatabase),
  );

  it.effect("loses their name to who waits for it", () =>
    Effect.gen(function* () {
      yield* sync();
      yield* sync({ id: OTHER });
      assert.strictEqual((yield* accountOf(OTHER))?.pendingUsername, "Me");
      yield* ban();
      assert.deepInclude(yield* accountOf(OTHER), {
        username: "Me",
        pendingUsername: null,
      });
    }).pipe(onOwnDatabase),
  );

  it.effect("is known by the name that others knew them by", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sync();
      yield* sync({ id: OTHER });
      // They wait for it, so theirs is one that we made up.
      yield* ban(OTHER);
      assert.strictEqual((yield* bansSaved)[0]?.username, "Me");
      assert.strictEqual((yield* accountOf())?.username, "Me");

      // Last synced before we kept the reported name, and banned again.
      yield* sql`delete from bans`;
      yield* sql`update accounts set reported_name = null`;
      yield* ban();
      yield* ban();
      assert.strictEqual((yield* bansSaved)[0]?.username, "Me");
    }).pipe(onOwnDatabase),
  );

  it.effect("isn't banned at all when moving a model fails", () =>
    Effect.gen(function* () {
      const world = yield* World;
      const { files } = world;
      yield* sync();
      files.set("me", "model").set("me-pet", "pet");
      world.brokenFile = "me-pet";
      const failed = yield* Effect.exit(ban());
      assert.isTrue(Exit.isFailure(failed));
      assert.deepStrictEqual(yield* bansSaved, []);
      assert.strictEqual((yield* accountOf())?.username, "Me");
      assert.deepStrictEqual([...files.keys()].toSorted(), ["me", "me-pet"]);

      world.brokenFile = null;
      yield* ban(ME, { removesProfile: true });
      assert.isUndefined(yield* accountOf());
      assert.deepStrictEqual([...files.keys()], []);
    }).pipe(onOwnDatabase),
  );
});

const quest = (name: string) =>
  QUESTS.find((quest) => quest.name === name)?.id ?? 0;

describe("a new profile that looks fake", () => {
  const fake = {
    skills: Object.fromEntries(
      SKILLS.slice(0, 18).map((name) => [name, 13_034_431]),
    ),
  };
  const refused = Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const [row] = yield* sql`
      select days, is_on_hiscores, is_allowed from refused_profiles
    `;
    return row;
  });
  const daysPass = Effect.fnUntraced(function* (days: number) {
    const sql = yield* SqlClient.SqlClient;
    const time = sql`make_interval(days => ${days})`;
    yield* sql`
      update refused_profiles set
        first_refused_at = first_refused_at - ${time},
        last_refused_at = last_refused_at - ${time}
    `;
  });

  it.effect("is refused and reported once, without a ban", () =>
    Effect.gen(function* () {
      const { news } = yield* World;
      assert.strictEqual(yield* tagOf(sync(fake)), "NotRealGame");
      assert.strictEqual(yield* tagOf(sync(fake)), "NotRealGame");
      assert.isUndefined(yield* accountOf());
      assert.deepStrictEqual(yield* bansSaved, []);
      assert.deepStrictEqual(yield* refused, {
        days: 1,
        isOnHiscores: false,
        isAllowed: false,
      });
      assert.deepStrictEqual(
        news.map(({ title }) => title),
        ["New profile refused, it looks fake"],
      );
    }).pipe(onOwnDatabase),
  );

  it.effect("is reported with what tells if it could be a real player", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* sync({ id: OTHER });
      world.hiscores = { skills: { Overall: 5_000, Attack: 5_000 } };
      yield* tagOf(sync({ ...fake, ...CLAN, username: "me" }));
      const [news] = world.news;
      assert.include(news?.description, "https://runeprofile.com/me");
      assert.include(news?.description, "Never banned by itself");
      const fields = news?.fields.map(({ name, value }) => [name, value]) ?? [];
      assert.deepInclude(Object.fromEntries(fields), {
        Name: "me",
        "Set to exactly 99": "18 of 24 skills",
        "Total XP": "234,619,758 \\(hiscores 5,000\\)",
        Clan: "The Pax",
        "Profile with this name":
          "Yes, on another account that synced less than an hour ago",
      });
      assert.notInclude(JSON.stringify(news), ME);
    }).pipe(onOwnDatabase),
  );

  it.effect("is one as soon as they sync something normal", () =>
    Effect.gen(function* () {
      yield* tagOf(sync(fake));
      yield* daysPass(30);
      yield* sync();
      assert.strictEqual((yield* accountOf())?.username, "Me");
      assert.isUndefined(yield* refused);
    }).pipe(onOwnDatabase),
  );

  it.effect("is one when the hiscores have the same XP", () =>
    Effect.gen(function* () {
      const world = yield* World;
      world.hiscores = { skills: fake.skills };
      const { created } = yield* sync(fake);
      assert.isTrue(created);
      assert.deepStrictEqual(world.news, []);
    }).pipe(onOwnDatabase),
  );

  it.effect("isn't held against anyone while the hiscores are down", () =>
    Effect.gen(function* () {
      const world = yield* World;
      world.hiscores = "down";
      assert.strictEqual(yield* tagOf(sync(fake)), "Unverified");
      assert.isUndefined(yield* accountOf());
      assert.isUndefined(yield* refused);
    }).pipe(onOwnDatabase),
  );

  it.effect("is banned after 3 days of trying, a week after the first", () =>
    Effect.gen(function* () {
      const { news } = yield* World;
      yield* tagOf(sync(fake));
      yield* daysPass(3);
      yield* tagOf(sync(fake));
      yield* daysPass(3);
      assert.strictEqual(yield* tagOf(sync(fake)), "NotRealGame");
      // Three days, but not a week yet.
      assert.deepStrictEqual(yield* bansSaved, []);
      yield* daysPass(1);
      assert.strictEqual(yield* tagOf(sync(fake)), "NotRealGame");
      assert.deepStrictEqual(yield* bansSaved, [
        { username: "Me", reason: "private_server", isAutomatic: true },
      ]);
      assert.isUndefined(yield* refused);
      assert.strictEqual(
        news.at(-1)?.title,
        "Account banned, it kept looking fake",
      );
      assert.include(news.at(-1)?.description, "on 4 different days");
      assert.strictEqual(yield* tagOf(sync()), "Banned");
    }).pipe(onOwnDatabase),
  );

  it.effect("isn't banned for two days, however far apart", () =>
    Effect.gen(function* () {
      yield* tagOf(sync(fake));
      yield* daysPass(60);
      yield* tagOf(sync(fake));
      assert.deepStrictEqual(yield* bansSaved, []);
    }).pipe(onOwnDatabase),
  );

  it.effect("is never banned if the hiscores knew the name once", () =>
    Effect.gen(function* () {
      const world = yield* World;
      world.hiscores = { skills: { Attack: 5_000 } };
      yield* tagOf(sync(fake));
      world.hiscores = null;
      for (let i = 0; i < 5; i++) {
        yield* daysPass(5);
        assert.strictEqual(yield* tagOf(sync(fake)), "NotRealGame");
      }
      assert.deepStrictEqual(yield* bansSaved, []);
    }).pipe(onOwnDatabase),
  );

  it.effect("is one once an admin allows it", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* tagOf(sync(fake));
      yield* sql`update refused_profiles set is_allowed = true`;
      // Something else that goes wrong doesn't use it up.
      yield* sql`alter table accounts add constraint broken check (false)`;
      assert.isTrue(Exit.isFailure(yield* Effect.exit(sync(fake))));
      yield* sql`alter table accounts drop constraint broken`;
      assert.isDefined(yield* refused);
      yield* sync(fake);
      assert.isUndefined(yield* refused);
      yield* sync(fake);
    }).pipe(onOwnDatabase),
  );

  it.effect("is not looked at once there is a profile", () =>
    Effect.gen(function* () {
      yield* sync();
      yield* sync({
        ...fake,
        quests: {
          [quest("Desert Treasure I")]: QuestState.FINISHED,
          [quest("Temple of Ikov")]: QuestState.NOT_STARTED,
        },
      });
      assert.isUndefined(yield* refused);
    }).pipe(onOwnDatabase),
  );
});
