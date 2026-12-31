import { assert, describe, it } from "@effect/vitest";
import { Effect, Redacted } from "effect";
import { SqlClient } from "effect/sql";
import { beforeEach, vi } from "vitest";

import type { AdminRpc } from "@runeprofile/contract/admin-rpc";
import { Database } from "@runeprofile/database";
import { Postgres, insert } from "@runeprofile/database/testing";
import { isPlaceholderUsername } from "@runeprofile/runescape/usernames";

import * as App from "../app.ts";
import { envOf } from "../recordings/testing/world.ts";
import { memoryBucket, memoryKv } from "../testing/request.ts";
import {
  accountIdOf,
  insertActivity,
  insertMember,
  uuid,
} from "../testing/rows.ts";

const [ALICE, BOB] = [accountIdOf("Alice"), accountIdOf("Bob")];

interface World {
  readonly admin: AdminRpc;
  readonly kv: Map<string, string>;
  readonly files: Map<string, string>;
  /** Where something was posted. */
  readonly posted: Array<string>;
  readonly purged: Array<string>;
  /** What Discord knows, by path. */
  readonly discord: Map<string, object>;
  refusal: Response | null;
  /** The XP that the hiscores have for a name. */
  readonly hiscores: Map<string, number>;
  areHiscoresDown: boolean;
}

/** Calls the whole API like the admin does. Alice and Bob are in The Pax. */
const withAdmin = <A, E>(
  test: (world: World) => Effect.Effect<A, E, SqlClient.SqlClient>,
) =>
  Effect.gen(function* () {
    const url = yield* Postgres.url;
    const { saved: kv, namespace } = memoryKv();
    const { files, bucket } = memoryBucket();
    const world: World = {
      admin: App.make({ ...envOf(url), KV: namespace, BUCKET: bucket }).admin,
      kv,
      files,
      posted: [],
      purged: [],
      discord: new Map(),
      refusal: null,
      hiscores: new Map(),
      areHiscoresDown: false,
    };
    vi.stubGlobal("fetch", async (input: string, init: RequestInit) => {
      const { hostname, pathname, searchParams } = new URL(input);
      if (hostname.endsWith("runescape.com")) {
        if (world.areHiscoresDown) return new Response("", { status: 503 });
        const xp = world.hiscores.get(searchParams.get("player") ?? "");
        return xp === undefined
          ? new Response("", { status: 404 })
          : Response.json({
              skills: [{ name: "Attack", xp }],
              activities: [],
            });
      }
      if (hostname === "api.cloudflare.com") {
        world.purged.push(new TextDecoder().decode(init.body as Uint8Array));
        return Response.json({});
      }
      const path = pathname.replace("/api/v10", "");
      if (init.method === "POST") {
        world.posted.push(path);
        return world.refusal?.clone() ?? Response.json({});
      }
      const known = world.discord.get(path);
      return known
        ? Response.json(known)
        : Response.json({ code: 50001 }, { status: 403 });
    });
    return yield* Effect.gen(function* () {
      yield* insertMember("Alice");
      yield* insertMember("Bob");
      return yield* test(world);
    }).pipe(Effect.provide(Database.layer(Redacted.make(url))));
  }).pipe(Effect.scoped);

/** The message that the admin gets to see. */
const messageOf = (call: Promise<unknown>) =>
  Effect.promise(() =>
    call.then(
      () => "It worked",
      ({ message }: Error) => message,
    ),
  );

/** Whose share images Cloudflare was told to forget. */
const purgedNames = (purged: ReadonlyArray<string>) =>
  purged
    .flatMap((body) => /\/og\/([^"/]+)\.png/.exec(body)?.[1] ?? [])
    .toSorted((a, b) => a.localeCompare(b));

const everything = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = (table: string) =>
    sql`select * from ${sql(table)} t order by t::text`;
  return yield* Effect.all({
    accounts: rows("accounts"),
    activities: rows("activities"),
    feeds: rows("clan_activities"),
    skills: rows("player_skills"),
    bans: rows("bans"),
  });
});

const watch = (channelId: string, targetType: string, targetId: string) =>
  insert("discord_watches", {
    id: `${channelId} ${targetType} ${targetId}`,
    channelId,
    targetType,
    targetId,
  });

const levelUp = (n: number, by = "Alice", level = 99) =>
  insertActivity({
    id: uuid(n),
    by,
    at: `2026-01-0${n} 12:00:00`,
    type: "level_up",
    data: { name: "Attack", level },
  });

beforeEach(() => {
  vi.stubGlobal("caches", {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error")
    .mockReset()
    .mockImplementation(() => {});
});

describe("the channels to post to again", () => {
  it.live("are those that hear of the player, with their names", () =>
    withAdmin(({ admin, discord }) =>
      Effect.gen(function* () {
        yield* watch("1", "player", ALICE);
        yield* watch("2", "clan", "the pax");
        yield* watch("2", "player", ALICE);
        yield* watch("3", "player", BOB);
        yield* watch("4", "clan", "Other");
        discord.set("/channels/1", { name: "drops", guild_id: "9" });
        discord.set("/guilds/9", { name: "Our server" });
        const channels = yield* Effect.promise(() =>
          admin.listResendChannels(ALICE),
        );
        assert.deepStrictEqual(channels, [
          {
            channelId: "1",
            via: ["player"],
            channelName: "drops",
            guildName: "Our server",
          },
          {
            channelId: "2",
            via: ["clan", "player"],
            channelName: null,
            guildName: null,
          },
        ]);
      }),
    ),
  );

  it.live("are none for someone we don't know", () =>
    withAdmin(({ admin }) =>
      Effect.gen(function* () {
        assert.strictEqual(
          yield* messageOf(admin.listResendChannels("nobody")),
          "Account not found.",
        );
      }),
    ),
  );
});

describe("posting again", () => {
  const resend = (activityIds: ReadonlyArray<string>) => ({
    accountId: ALICE as string,
    channelId: "1",
    ignoreFilters: false,
    activityIds,
  });

  it.live("posts what is theirs, and says what isn't", () =>
    withAdmin(({ admin, posted }) =>
      Effect.gen(function* () {
        yield* watch("1", "player", ALICE);
        yield* levelUp(1);
        yield* levelUp(2, "Bob");
        yield* insertActivity({
          id: uuid(3),
          by: "Alice",
          at: "2026-01-03",
          type: "level_up",
          data: { something: "else" },
        });
        const before = yield* everything;
        const result = yield* Effect.promise(() =>
          admin.resendActivities(
            resend([uuid(1), uuid(1), uuid(2), uuid(3), uuid(4)]),
          ),
        );
        assert.deepStrictEqual(result, {
          channels: [{ channelId: "1", activityCount: 1, messagesSent: 1 }],
          activitiesNotFound: 3,
        });
        assert.deepStrictEqual(posted, ["/channels/1/messages"]);
        assert.deepStrictEqual(yield* everything, before);
      }),
    ),
  );

  it.live("says why it wasn't posted", () =>
    withAdmin((world) =>
      Effect.gen(function* () {
        const { admin, posted } = world;
        yield* levelUp(1);
        yield* levelUp(2, "Bob");
        const tooMany = Array.from({ length: 26 }, (_, n) => uuid(n));
        const messages = yield* Effect.forEach(
          [
            resend([]),
            resend(tooMany),
            resend([uuid(2)]),
            { ...resend([uuid(1)]), accountId: "nobody" },
          ],
          (input) => messageOf(admin.resendActivities(input)),
        );
        assert.deepStrictEqual(messages, [
          "No activities selected.",
          "Select at most 25 activities per resend.",
          "None of the selected activities could be resent.",
          "Account not found.",
        ]);

        const again = Effect.promise(() =>
          admin.resendActivities(resend([uuid(1)])),
        );
        assert.deepStrictEqual(yield* again, {
          channels: [],
          skipped: "no_watching_channels",
          activitiesNotFound: 0,
        });
        assert.lengthOf(posted, 0);

        yield* watch("1", "player", ALICE);
        world.refusal = Response.json({ code: 50001 }, { status: 403 });
        assert.deepStrictEqual((yield* again).channels, [
          {
            channelId: "1",
            activityCount: 1,
            messagesSent: 0,
            error: 'Discord message failed (403): {"code":50001}',
          },
        ]);
      }),
    ),
  );
});

describe("a ban", () => {
  const ban = {
    accountId: ALICE as string,
    reason: "abuse" as const,
    note: "Because",
    deletesProfile: false,
  };

  it.live("hides the profile, and only that one", () =>
    withAdmin(({ admin, purged }) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const { accounts } = yield* everything;
        yield* Effect.promise(() => admin.banAccount(ban));
        const after = yield* everything;
        assert.deepStrictEqual(
          yield* sql`select username, reason, note, is_automatic from bans`,
          [
            {
              username: "Alice",
              reason: "abuse",
              note: "Because",
              isAutomatic: false,
            },
          ],
        );
        assert.deepStrictEqual(
          after.accounts.filter(({ id }) => id === BOB),
          accounts.filter(({ id }) => id === BOB),
        );
        assert.lengthOf(purged, 1);
        assert.include(purged[0], "/og/Alice.png");
      }),
    ),
  );

  it.live("can delete the profile too", () =>
    withAdmin(({ admin }) =>
      Effect.gen(function* () {
        yield* Effect.promise(() =>
          admin.banAccount({ ...ban, deletesProfile: true }),
        );
        const { accounts, bans } = yield* everything;
        assert.deepStrictEqual(
          accounts.map(({ id }) => id),
          [BOB],
        );
        assert.lengthOf(bans, 1);
      }),
    ),
  );

  it.live("works for someone we refused before they had a profile", () =>
    withAdmin(({ admin }) =>
      Effect.gen(function* () {
        const accountId = accountIdOf("Fake");
        assert.strictEqual(
          yield* messageOf(admin.banAccount({ ...ban, accountId })),
          "Account not found.",
        );
        yield* insert("refused_profiles", {
          accountId,
          username: "Fake",
          sign: "xp_rate",
        });
        yield* Effect.promise(() => admin.banAccount({ ...ban, accountId }));
        const { bans } = yield* everything;
        assert.nestedPropertyVal(bans, "[0].username", "Fake");
      }),
    ),
  );

  it.live("of someone we refused leaves a profile they got since", () =>
    withAdmin(({ admin }) =>
      Effect.gen(function* () {
        const before = yield* everything;
        assert.strictEqual(
          yield* messageOf(
            admin.banAccount({ ...ban, expectsNoProfile: true }),
          ),
          "They got a real profile since you looked. Nothing was done. Look at it first.",
        );
        assert.deepStrictEqual(yield* everything, before);
      }),
    ),
  );

  it.live("needs a reason that we know", () =>
    withAdmin(({ admin }) =>
      Effect.gen(function* () {
        const input = { ...ban, reason: "because" } as unknown as typeof ban;
        assert.include(yield* messageOf(admin.banAccount(input)), "reason");
        assert.lengthOf((yield* everything).bans, 0);
      }),
    ),
  );
});

describe("changing a player", () => {
  const update = (changes: object) => ({ accountId: ALICE as string, changes });

  it.live("changes what is given, and nothing of anyone else", () =>
    withAdmin(({ admin, kv }) =>
      Effect.gen(function* () {
        const before = yield* everything;
        kv.set(`diff:${ALICE}`, "progress").set(`diff:${BOB}`, "progress");
        yield* Effect.promise(() =>
          admin.updateAccount(
            update({ clanRank: null, clanIcon: -1, groupName: "Duo" }),
          ),
        );
        assert.deepStrictEqual(yield* everything, {
          ...before,
          accounts: before.accounts.map((account) =>
            account.id === ALICE
              ? { ...account, clanRank: null, clanIcon: -1, groupName: "Duo" }
              : account,
          ),
        });
        assert.deepStrictEqual([...kv.keys()], [`diff:${BOB}`]);
        yield* Effect.promise(() => admin.updateAccount(update({})));
      }),
    ),
  );

  it.live("takes their models along to a new name, and frees the old one", () =>
    withAdmin(({ admin, files, purged }) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        files.set("alice", "model").set("alice-pet", "pet").set("bob", "bobs");
        yield* sql`
          update accounts set pending_username = 'Alice' where id = ${BOB}
        `;
        yield* sql`
          update accounts set pending_username = 'NEW' where id = ${ALICE}
        `;
        yield* Effect.promise(() =>
          admin.updateAccount(update({ username: "New" })),
        );
        assert.deepStrictEqual(
          yield* sql`
            select id, username, pending_username from accounts order by id
          `,
          [
            { id: ALICE, username: "New", pendingUsername: null },
            { id: BOB, username: "Alice", pendingUsername: null },
          ],
        );
        assert.deepStrictEqual(Object.fromEntries(files), {
          new: "model",
          "new-pet": "pet",
          alice: "bobs",
        });
        // Of the old name twice: after someone left it, and after Bob got it.
        assert.deepStrictEqual(purgedNames(purged), [
          "Alice",
          "Alice",
          "Bob",
          "New",
        ]);
      }),
    ),
  );

  it.live("gives nobody the name of someone else", () =>
    withAdmin(({ admin }) =>
      Effect.gen(function* () {
        const before = yield* everything;
        const messages = yield* Effect.forEach(
          ["BOB", "", " spaces ", "x".repeat(21)],
          (username) => messageOf(admin.updateAccount(update({ username }))),
        );
        assert.strictEqual(messages[0], "Username is already taken.");
        assert.notInclude(messages, "It worked");
        assert.strictEqual(
          yield* messageOf(
            admin.updateAccount({ accountId: "nobody", changes: {} }),
          ),
          "Account not found.",
        );
        assert.deepStrictEqual(yield* everything, before);
      }),
    ),
  );

  it.live("takes a no-break space for a normal one", () =>
    withAdmin(({ admin }) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const username = "New\u00a0Name";
        yield* Effect.promise(() => admin.updateAccount(update({ username })));
        assert.deepStrictEqual(
          yield* sql`select username from accounts where id = ${ALICE}`,
          [{ username: "New Name" }],
        );
      }),
    ),
  );

  it.live("does nothing while they are banned", () =>
    withAdmin(({ admin }) =>
      Effect.gen(function* () {
        yield* insert("bans", {
          accountId: ALICE,
          username: "Alice",
          reason: "abuse",
        });
        const before = yield* everything;
        assert.strictEqual(
          yield* messageOf(admin.updateAccount(update({ username: "New" }))),
          "They are banned, so their profile can't be changed.",
        );
        assert.deepStrictEqual(yield* everything, before);
      }),
    ),
  );

  it.live("gives a name once, when two get it at the same time", () =>
    withAdmin(({ admin }) =>
      Effect.gen(function* () {
        const messages = yield* Effect.forEach(
          [ALICE, BOB],
          (accountId) =>
            messageOf(
              admin.updateAccount({ accountId, changes: { username: "New" } }),
            ),
          { concurrency: "unbounded" },
        );
        assert.deepStrictEqual(messages.toSorted(), [
          "It worked",
          "Username is already taken.",
        ]);
      }),
    ),
  );
});

describe("deleting a player", () => {
  it.live("deletes everything of them, and nothing of anyone else", () =>
    withAdmin(({ admin, kv, files, purged }) =>
      Effect.gen(function* () {
        yield* levelUp(1);
        yield* levelUp(2, "Bob");
        yield* insert("player_skills", [
          { accountId: ALICE, xp: [1] },
          { accountId: BOB, xp: [2] },
        ]);
        kv.set(`diff:${ALICE}`, "progress").set(`diff:${BOB}`, "progress");
        files.set("alice", "model").set("alice-pet", "pet").set("bob", "bobs");
        const before = yield* everything;
        yield* Effect.promise(() => admin.deleteAccount(ALICE));
        const after = yield* everything;
        assert.deepStrictEqual(after, {
          accounts: before.accounts.filter(({ id }) => id === BOB),
          activities: before.activities.filter(({ id }) => id === uuid(2)),
          feeds: before.feeds.filter(
            ({ activityId }) => activityId === uuid(2),
          ),
          skills: before.skills.filter(({ accountId }) => accountId === BOB),
          bans: [],
        });
        assert.deepStrictEqual([...kv.keys()], [`diff:${BOB}`]);
        assert.deepStrictEqual([...files.keys()], ["bob"]);
        assert.deepStrictEqual(purgedNames(purged), ["Alice"]);
      }),
    ),
  );

  it.live("gives their name to who waits for it, at once", () =>
    withAdmin(({ admin, files }) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        files.set("alice", "model").set("bob", "bobs");
        yield* sql`
          update accounts set pending_username = 'Alice' where id = ${BOB}
        `;
        yield* Effect.promise(() => admin.deleteAccount(ALICE));
        assert.deepStrictEqual(
          yield* sql`select id, username, pending_username from accounts`,
          [{ id: BOB, username: "Alice", pendingUsername: null }],
        );
        assert.deepStrictEqual(Object.fromEntries(files), { alice: "bobs" });
      }),
    ),
  );

  it.live("is done once, also when asked twice at the same time", () =>
    withAdmin(({ admin }) =>
      Effect.gen(function* () {
        const messages = yield* Effect.replicateEffect(
          Effect.suspend(() => messageOf(admin.deleteAccount(ALICE))),
          3,
          { concurrency: "unbounded" },
        );
        assert.deepStrictEqual(messages.toSorted(), [
          "Account not found.",
          "Account not found.",
          "It worked",
        ]);
      }),
    ),
  );

  it.live("deletes nothing when it fails halfway, and keeps why to us", () =>
    withAdmin(({ admin, files }) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* levelUp(1);
        files.set("alice", "model");
        yield* sql`
          create function refuse() returns trigger language plpgsql
          as $$ begin raise exception 'a secret of ours'; end $$
        `;
        yield* sql`
          create trigger refuse before delete on accounts
          for each row execute function refuse()
        `;
        const before = yield* everything;
        assert.strictEqual(
          yield* messageOf(admin.deleteAccount(ALICE)),
          "Something unexpected went wrong. The log says what.",
        );
        assert.deepStrictEqual(yield* everything, before);
        assert.isTrue(files.has("alice"));
        assert.include(
          JSON.stringify(vi.mocked(console.error).mock.calls),
          "a secret of ours",
        );
      }),
    ),
  );
});

describe("giving a name", () => {
  it.live("takes it from who has it, unless they changed since", () =>
    withAdmin(({ admin, purged }) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* sql`
          update accounts set pending_username = 'Bob' where id = ${ALICE}
        `;
        const [bob] = yield* sql<{ readonly updatedAt: string }>`
          select updated_at from accounts where id = ${BOB}
        `;
        const grant = (updatedAt: string) =>
          messageOf(
            admin.giveName({
              accountId: ALICE,
              username: "Alice",
              pendingUsername: "Bob",
              holder: { id: BOB, updatedAt },
            }),
          );
        const changed =
          "Something about this name changed since you looked. Nothing was done.";
        assert.strictEqual(yield* grant("2026-01-01 00:00:00"), changed);
        assert.strictEqual(yield* grant(bob?.updatedAt ?? ""), "It worked");
        assert.strictEqual(yield* grant(bob?.updatedAt ?? ""), changed);
        const [alice, archived] = yield* sql<{ readonly username: string }>`
          select username from accounts order by id
        `;
        assert.strictEqual(alice?.username, "Bob");
        assert.isTrue(isPlaceholderUsername(archived?.username ?? ""));
        assert.deepStrictEqual(purgedNames(purged), ["Alice", "Bob", "Bob"]);
      }),
    ),
  );
});

describe("checking a name", () => {
  const level99 = 13_034_431;
  const rest = { claimant: { totalLevel: 99 }, holder: { totalLevel: 50 } };

  it.live("says whose XP the hiscores have for it", () =>
    withAdmin((world) =>
      Effect.gen(function* () {
        const { admin, hiscores } = world;
        const sql = yield* SqlClient.SqlClient;
        yield* insert("player_skills", [
          { accountId: ALICE, xp: [level99] },
          { accountId: BOB, xp: [101_333] },
        ]);
        const check = Effect.promise(() => admin.checkName(ALICE));
        assert.strictEqual(
          yield* messageOf(admin.checkName(ALICE)),
          "This player doesn't wait for a name anymore.",
        );

        yield* sql`
          update accounts set pending_username = 'Bob' where id = ${ALICE}
        `;
        assert.deepStrictEqual(yield* check, {
          hiscores: "unknown",
          claimant: { ...rest.claimant, fit: null },
          holder: { ...rest.holder, fit: null },
        });
        hiscores.set("Bob", level99);
        assert.deepStrictEqual(yield* check, {
          hiscores: "known",
          claimant: { ...rest.claimant, fit: "match" },
          holder: { ...rest.holder, fit: "mismatch" },
        });
        hiscores.set("Bob", level99 * 1.05);
        assert.strictEqual((yield* check).claimant.fit, "close");
        world.areHiscoresDown = true;
        assert.deepStrictEqual(yield* check, {
          hiscores: "unavailable",
          claimant: { ...rest.claimant, fit: null },
          holder: { ...rest.holder, fit: null },
        });

        yield* sql`
          update accounts set pending_username = 'Free' where id = ${ALICE}
        `;
        assert.isNull((yield* check).holder);
      }),
    ),
  );

  it.live("draws a face for everyone, also for who has no model", () =>
    withAdmin(({ admin }) =>
      Effect.gen(function* () {
        const face = yield* Effect.promise(() => admin.drawFace("Alice"));
        const signature = new TextDecoder("latin1").decode(face.slice(1, 4));
        assert.strictEqual(signature, "PNG");
      }),
    ),
  );
});
