import { assert, describe, it } from "@effect/vitest";
import { Effect, Option, Struct } from "effect";
import { SqlClient } from "effect/sql";

import { insert } from "@runeprofile/database/testing";
import { accountTypeOf } from "@runeprofile/domain/account";
import {
  isPlaceholderUsername,
  placeholderUsername,
} from "@runeprofile/runescape/usernames";

import { changesOf } from "../testing/changes.ts";
import { accountIdOf, insertAccount, uuid } from "../testing/rows.ts";
import { type Worker, withWorker } from "../testing/worker.ts";
import type { Account } from "./account.ts";
import * as AccountsSql from "./accounts-sql.ts";

const [ALICE, BOB] = [accountIdOf("Alice"), accountIdOf("Bob")];

type Client = Worker["Service"]["client"];

/** Alice wants the name of Bob, who is gone for years. */
const insertClaim = Effect.gen(function* () {
  yield* insertAccount("Alice", { pendingUsername: "Bob" });
  yield* insertAccount("Bob", { updatedAt: "2020-01-01 00:00:00.123456" });
});

/** As the page does, with what is on the screen. */
const give = (
  client: Client,
  { id, username, wantedName }: Account,
  onlyIfFree = false,
) =>
  wantedName === null
    ? Effect.die("They want no name")
    : client.accounts.giveName({
        payload: { accountId: id, username, wantedName, onlyIfFree },
      });

const find = (client: Client, username: string) =>
  client.accounts.find({ payload: { username } });

const usernames = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ id: string; username: string }>`
    select id, username from accounts
  `;
  return Object.fromEntries(rows.map(({ id, username }) => [id, username]));
});

describe("finding accounts", () => {
  it.live("goes by a part of the name, or the start of the id", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        for (const name of ["Example", "Old Example", "exam", "100% Exam_x"]) {
          yield* insertAccount(name);
        }
        yield* insertAccount("~abc");
        yield* insert("bans", {
          accountId: accountIdOf("~abc"),
          username: "Exambot",
          reason: "abuse",
        });
        const search = (term: string) =>
          client.accounts
            .search({ payload: { term, limit: 25 } })
            .pipe(Effect.map((found) => found.map(Struct.get("username"))));

        assert.deepStrictEqual(yield* search(" EXAM "), [
          "exam",
          "~abc",
          "Example",
          "100% Exam_x",
          "Old Example",
        ]);
        assert.deepStrictEqual(yield* search(accountIdOf("Example")), [
          "Example",
        ]);
        assert.deepStrictEqual(
          yield* search(accountIdOf("Example").slice(0, 13)),
          ["Example"],
        );
        // In a pattern these stand for something else.
        assert.deepStrictEqual(yield* search("0% e"), ["100% Exam_x"]);
        assert.deepStrictEqual(yield* search("e%m"), []);
        assert.deepStrictEqual(yield* search("e_a"), []);
        assert.deepStrictEqual(yield* search("  "), []);

        const placeholder = placeholderUsername();
        yield* insertAccount(placeholder);
        assert.deepStrictEqual(yield* search(placeholder), [placeholder]);
      }),
    ),
  );

  it.live("opens someone who is banned by the name they had", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        yield* insertAccount("~abc");
        yield* insert("bans", {
          accountId: accountIdOf("~abc"),
          username: "Alice",
          reason: "abuse",
        });
        const banned = yield* find(client, "alice");
        assert.strictEqual(banned.id, accountIdOf("~abc"));
        assert.strictEqual(banned.bannedName, "Alice");

        // Someone else can have that name since.
        yield* insertAccount("Alice");
        const { id } = yield* find(client, "alice");
        assert.strictEqual(id, ALICE);
      }),
    ),
  );

  it.live("doesn't read everybody to find one", () =>
    withWorker(() =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const queries = yield* AccountsSql.make;
        const read = sql<{ rows: number }>`
          select seq_tup_read::int as rows from pg_stat_xact_user_tables
          where relname = 'accounts'
        `.pipe(Effect.map(([accounts]) => accounts?.rows));
        yield* sql.withTransaction(
          Effect.gen(function* () {
            yield* insertAccount("Alice");
            yield* sql`
              insert into accounts
              select (jsonb_populate_record(accounts, jsonb_build_object(
                'id', md5(n::text), 'username', 'Example ' || n
              ))).*
              from accounts, generate_series(1, 5000) as n
            `;
            yield* sql`analyze accounts`;
            const before = yield* read;
            const found = yield* queries.find("example 7");
            assert.strictEqual(Option.getOrThrow(found).username, "Example 7");
            assert.strictEqual(yield* read, before);
          }),
        );
      }),
    ),
  );

  it.live("gives as many as were asked for", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        for (let n = 10; n < 40; n++) yield* insertAccount(`Example ${n}`);
        const countOf = (limit: number) =>
          client.accounts
            .search({ payload: { term: "example", limit } })
            .pipe(Effect.map((found) => found.length));
        assert.strictEqual(yield* countOf(9), 9);
        assert.strictEqual(yield* countOf(101), 30);
      }),
    ),
  );

  it.live("shows perks, a ban, a resync and a wanted name", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        yield* insertClaim;
        const sql = yield* SqlClient.SqlClient;
        yield* sql`
          update accounts set
            force_resync_items = true,
            updated_at = '2026-01-15 12:00:00.123456',
            created_at = '2026-01-01 12:00:00'
          where id = ${ALICE}
        `;
        yield* insert("supporters", {
          accountId: ALICE,
          isClanEditor: true,
          patreonTier: "clan",
          cosmetics: { nameEffect: "gold", backdrop: "not-there-anymore" },
        });
        const { wantedName, ...alice } = yield* find(client, "ALICE");
        assert.deepStrictEqual(alice, {
          id: ALICE,
          username: "Alice",
          accountType: accountTypeOf(0),
          bannedName: null,
          clanName: "The Pax",
          clanRank: 1,
          clanIcon: 1,
          clanTitle: "Member",
          groupName: null,
          isResyncQueued: false,
          isLogQuiet: true,
          perks: ["isClanEditor"],
          support: {
            cosmetics: { nameEffect: "gold" },
            isEarlySupporter: false,
            patreonTier: "clan",
          },
          createdAt: "2026-01-01 12:00:00" as Account["createdAt"],
          updatedAt: "2026-01-15 12:00:00.123456" as Account["updatedAt"],
        });
        assert.strictEqual(wantedName?.name, "Bob");
        assert.strictEqual(wantedName?.holder?.username, "Bob");
        assert.isTrue(wantedName?.holder?.isStale);
        assert.isAbove(wantedName?.holder?.idleDays ?? 0, 2000);

        const nobody = yield* Effect.flip(find(client, "Nobody"));
        assert.strictEqual(nobody._tag, "AccountNotFound");
      }),
    ),
  );
});

describe("changing an account", () => {
  it.live("changes what was filled in, and moves their files", () =>
    withWorker(({ client, outside }) =>
      Effect.gen(function* () {
        yield* insertAccount("Alice");
        yield* insertAccount("Bob");
        outside.files.set("alice", "model").set("alice-pet", "pet");
        outside.files.set("bob", "of Bob");
        outside.kv.set(`diff:${ALICE}`, "old").set(`diff:${BOB}`, "old");
        const { changes } = yield* changesOf(
          client.accounts.update({
            payload: {
              accountId: ALICE,
              changes: { username: "Example", clanRank: null },
            },
          }),
        );
        const { accounts, ...others } = changes;
        assert.deepStrictEqual(others, {});
        const [before, after] = [accounts?.went[0], accounts?.came[0]];
        assert.strictEqual(accounts?.went.length, 1);
        assert.deepStrictEqual(after, {
          ...before,
          username: "Example",
          clan_rank: null,
        });
        assert.deepStrictEqual(Object.fromEntries(outside.files), {
          example: "model",
          "example-pet": "pet",
          bob: "of Bob",
        });
        assert.deepStrictEqual([...outside.kv.keys()], [`diff:${BOB}`]);
      }),
    ),
  );

  it.live("doesn't take the name of someone else", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        yield* insertAccount("Alice");
        yield* insertAccount("Bob");
        const { changes, result } = yield* changesOf(
          Effect.flip(
            client.accounts.update({
              payload: { accountId: ALICE, changes: { username: "BOB" } },
            }),
          ),
        );
        assert.deepInclude(result, { message: "Username is already taken." });
        assert.deepStrictEqual(changes, {});
      }),
    ),
  );

  it.live("queues and cancels a resync, for them only", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        yield* insertAccount("Alice");
        yield* insertAccount("Bob");
        const set = (isQueued: boolean) =>
          client.accounts.setResync({
            payload: { accountId: ALICE, isQueued },
          });
        const { changes } = yield* changesOf(set(true));
        assert.deepStrictEqual(Object.keys(changes), ["accounts"]);
        assert.deepStrictEqual(changes["accounts"]?.came, [
          {
            ...changes["accounts"]?.went[0],
            force_resync: true,
            force_resync_items: true,
          },
        ]);
        assert.isTrue((yield* find(client, "Alice")).isResyncQueued);
        yield* set(false);
        const alice = yield* find(client, "Alice");
        assert.isFalse(alice.isResyncQueued);
        // Items can have been deleted, and would be posted as new.
        assert.isTrue(alice.isLogQuiet);
        assert.isFalse((yield* find(client, "Bob")).isResyncQueued);
      }),
    ),
  );

  it.live("gives and takes a perk, and leaves the rest of it alone", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        yield* insertAccount("Alice");
        yield* insertAccount("Bob");
        yield* insert("supporters", {
          accountId: BOB,
          isEarlySupporter: true,
          patreonTier: "clan",
          updatedAt: "2026-01-01 00:00:00",
        });
        const set = (
          accountId: typeof ALICE,
          perk: "hasFreeClanPerks" | "isEarlySupporter",
          isGranted: boolean,
        ) =>
          client.accounts.setPerk({ payload: { accountId, perk, isGranted } });

        yield* set(ALICE, "hasFreeClanPerks", true);
        assert.deepStrictEqual((yield* find(client, "Alice")).perks, [
          "hasFreeClanPerks",
        ]);
        const { changes } = yield* changesOf(
          set(BOB, "isEarlySupporter", false),
        );
        assert.deepStrictEqual(Object.keys(changes), ["supporters"]);
        const [came] = changes["supporters"]?.came ?? [];
        assert.deepStrictEqual(changes["supporters"]?.went, [
          {
            ...came,
            is_early_supporter: true,
            updated_at: "2026-01-01T00:00:00",
          },
        ]);

        const nobody = yield* Effect.flip(
          set(accountIdOf("nobody"), "isEarlySupporter", true),
        );
        assert.strictEqual(nobody._tag, "AccountNotFound");
      }),
    ),
  );
});

describe("deleting an account", () => {
  /** With something in as many tables as we can. */
  const insertEverything = Effect.fnUntraced(function* (
    username: string,
    n: number,
  ) {
    const accountId = accountIdOf(username);
    yield* insertAccount(username);
    yield* insert("activities", {
      id: uuid(n),
      accountId,
      type: "level_up",
      data: { name: "Attack", level: 99 },
    });
    yield* insert("clan_activities", {
      activityId: uuid(n),
      clanName: "the pax",
      activityType: "level_up",
    });
    yield* insert("player_items", {
      accountId,
      ids: "{4151}",
      quantities: "{1}",
      loggedAt: '{"2026-01-01 00:00:00"}',
    });
    yield* insert("supporters", { accountId, isEarlySupporter: true });
    yield* insert("clan_pages", { accountId, clanName: `Clan of ${username}` });
  });

  const remove = (client: Client) =>
    client.accounts.remove({ payload: { accountId: ALICE } });

  it.live("takes everything of theirs, and nothing of someone else", () =>
    withWorker(({ client, outside }) =>
      Effect.gen(function* () {
        yield* insertEverything("Alice", 1);
        yield* insertEverything("Bob", 2);
        outside.files.set("alice", "a").set("alice-pet", "b").set("bob", "c");
        const { changes } = yield* changesOf(remove(client));
        assert.deepStrictEqual(Object.keys(changes).toSorted(), [
          "accounts",
          "activities",
          "clan_activities",
          "clan_pages",
          "player_items",
          "supporters",
        ]);
        for (const { came, went } of Object.values(changes)) {
          assert.deepStrictEqual(came, []);
          assert.strictEqual(went.length, 1);
          const [row] = went;
          assert.include(
            [ALICE, uuid(1)],
            row?.["account_id"] ?? row?.["activity_id"] ?? row?.["id"],
          );
        }
        assert.deepStrictEqual([...outside.files.keys()], ["bob"]);
      }),
    ),
  );

  it.live("happens once for two at the same time", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        yield* insertEverything("Alice", 1);
        yield* insertEverything("Bob", 2);
        const attempts = yield* Effect.all(
          [Effect.result(remove(client)), Effect.result(remove(client))],
          { concurrency: "unbounded" },
        );
        const failures = attempts.filter(({ _tag }) => _tag === "Failure");
        assert.isAtMost(failures.length, 1);
        assert.deepStrictEqual(yield* usernames, { [BOB]: "Bob" });
      }),
    ),
  );

  it.live("can be tried again after the answer was lost", () =>
    withWorker(({ client, outside }) =>
      Effect.gen(function* () {
        yield* insertEverything("Alice", 1);
        outside.losesAnswers = true;
        const lost = yield* Effect.flip(remove(client));
        assert.deepInclude(lost, {
          _tag: "MaybeDone",
          message: "Network connection lost.",
        });
        outside.losesAnswers = false;
        const again = yield* Effect.flip(remove(client));
        assert.deepInclude(again, {
          _tag: "NotDone",
          message: "Account not found.",
        });
        assert.deepStrictEqual(yield* usernames, {});
      }),
    ),
  );
});

describe("giving a name", () => {
  it.live("gives it to who waits, and a placeholder to who had it", () =>
    withWorker(({ client, outside }) =>
      Effect.gen(function* () {
        yield* insertClaim;
        yield* insertAccount("Example");
        outside.files.set("alice", "of Alice").set("bob", "of Bob");
        yield* give(client, yield* find(client, "Alice"));
        const names = yield* usernames;
        assert.strictEqual(names[ALICE], "Bob");
        assert.isTrue(isPlaceholderUsername(names[BOB] ?? ""));
        assert.strictEqual(names[accountIdOf("Example")], "Example");
        assert.strictEqual(outside.files.get("bob"), "of Alice");
        assert.strictEqual(
          outside.files.get(names[BOB]?.toLowerCase() ?? ""),
          "of Bob",
        );
        assert.isNull((yield* find(client, "Bob")).wantedName);
      }),
    ),
  );

  it.live("does nothing when something changed since the page was open", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* insertClaim;
        const seen = yield* find(client, "Alice");
        // Bob is back.
        yield* sql`update accounts set updated_at = now() where id = ${BOB}`;
        const { changes, result } = yield* changesOf(
          Effect.flip(give(client, seen)),
        );
        assert.include(result.message, "changed since you looked");
        assert.deepStrictEqual(changes, {});

        yield* sql`delete from accounts where id = ${BOB}`;
        assert.include(
          (yield* Effect.flip(give(client, seen))).message,
          "changed since you looked",
        );
        assert.strictEqual((yield* usernames)[ALICE], "Alice");
      }),
    ),
  );

  it.live("leaves a name that isn't free when it is one of many", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* insertClaim;
        yield* insertAccount("Example", { pendingUsername: "Nobody" });
        const free = [
          yield* find(client, "Alice"),
          yield* find(client, "Example"),
        ];

        // Bob was here, and someone else took the name that nobody had.
        yield* sql`update accounts set updated_at = now() - interval '29 days' where id = ${BOB}`;
        yield* insertAccount("Nobody");
        const now = [
          yield* find(client, "Alice"),
          yield* find(client, "Example"),
        ];
        const refusals = yield* changesOf(
          Effect.forEach([...free, ...now], (seen) =>
            Effect.map(Effect.flip(give(client, seen, true)), ({ message }) =>
              message.replace(". Nothing was done.", ""),
            ),
          ),
        );
        const changed = "Something about this name changed since you looked";
        assert.deepStrictEqual(refusals, {
          result: [
            changed,
            changed,
            "Bob may still play with this name",
            "Nobody may still play with this name",
          ],
          changes: {},
        });

        yield* sql`update accounts set updated_at = now() - interval '31 days' where id = ${BOB}`;
        yield* give(client, yield* find(client, "Alice"), true);
        assert.strictEqual((yield* usernames)[ALICE], "Bob");
      }),
    ),
  );

  it.live("happens once for a double click and for two tabs", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        yield* insertClaim;
        const seen = yield* find(client, "Alice");
        const attempts = yield* Effect.all(
          [
            Effect.result(give(client, seen)),
            Effect.result(give(client, seen)),
          ],
          { concurrency: "unbounded" },
        );
        assert.sameMembers(
          attempts.map(({ _tag }) => _tag),
          ["Success", "Failure"],
        );
        const names = yield* usernames;
        assert.strictEqual(names[ALICE], "Bob");
        yield* Effect.flip(give(client, seen));
        assert.deepStrictEqual(yield* usernames, names);
      }),
    ),
  );

  it.live("doesn't happen again after the answer was lost", () =>
    withWorker(({ client, outside }) =>
      Effect.gen(function* () {
        yield* insertClaim;
        const seen = yield* find(client, "Alice");
        outside.losesAnswers = true;
        const lost = yield* Effect.flip(give(client, seen));
        assert.strictEqual(lost._tag, "MaybeDone");
        outside.losesAnswers = false;
        const names = yield* usernames;
        assert.strictEqual(names[ALICE], "Bob");
        yield* Effect.flip(give(client, seen));
        assert.deepStrictEqual(yield* usernames, names);
      }),
    ),
  );

  it.live("can be called off, if they still want the same one", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        yield* insertClaim;
        yield* insertAccount("Example", { pendingUsername: "Bob" });
        const clear = (name: string) =>
          client.accounts.clearName({ payload: { accountId: ALICE, name } });
        yield* Effect.flip(clear("Another"));
        const { changes } = yield* changesOf(clear("Bob"));
        const { accounts, ...others } = changes;
        assert.deepStrictEqual(others, {});
        assert.deepStrictEqual(accounts?.came, [
          { ...accounts?.went[0], pending_username: null },
        ]);
        assert.isNull((yield* find(client, "Alice")).wantedName);
      }),
    ),
  );
});
