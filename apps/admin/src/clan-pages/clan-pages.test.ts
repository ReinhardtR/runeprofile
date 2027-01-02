import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

import { insert } from "@runeprofile/database/testing";
import { CLAN_OWNER_RANK } from "@runeprofile/domain/clan";

import { TOKEN_HEADER } from "../access/check-access.ts";
import { changesOf } from "../testing/changes.ts";
import { accountIdOf, insertAccount, uuid } from "../testing/rows.ts";
import { SITE, type Worker, withWorker } from "../testing/worker.ts";
import type { SeenPage } from "./clan-pages-api.ts";

const [ALICE, BOB] = [accountIdOf("Alice"), accountIdOf("Bob")];

type Client = Worker["Service"]["client"];

/** Alice's version is approved, and Bob, who owns the clan, sent one in too. */
const insertPages = Effect.gen(function* () {
  yield* insertAccount("Alice");
  yield* insertAccount("Bob", { clanRank: CLAN_OWNER_RANK });
  yield* insertAccount("Example", { clanName: "Other" });
  yield* insert("supporters", { accountId: ALICE, isClanEditor: true });
  yield* insert("clan_pages", [
    {
      accountId: ALICE,
      clanName: "THE PAX",
      status: "approved",
      logo: "alice.png",
      banner: "alice.jpg",
      links: { discord: "https://discord.gg/example" },
      updatedAt: "2026-01-01 00:00:00.123456",
    },
    {
      accountId: BOB,
      clanName: "The Pax",
      logo: "bob.png",
      links: {},
      updatedAt: "2026-01-02 00:00:00.123456",
    },
    {
      accountId: accountIdOf("Example"),
      clanName: "Other",
      status: "approved",
      links: {},
      updatedAt: "2026-01-03 00:00:00",
    },
  ]);
});

const pageOf = Effect.fnUntraced(function* (client: Client, username: string) {
  const pages = yield* client.clanPages.list();
  const page = pages.find((page) => page.username === username);
  return yield* Effect.fromNullishOr(page).pipe(Effect.orDie);
});

const statuses = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ username: string; status: string }>`
    select username, status
    from clan_pages join accounts on id = account_id order by username
  `;
  return Object.fromEntries(rows.map((row) => [row.username, row.status]));
});

describe("clan pages", () => {
  it.live("are listed with who may have one", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        yield* insertPages;
        const pages = yield* client.clanPages.list();
        assert.deepStrictEqual(
          pages.map(({ username }) => username),
          ["Bob", "Alice", "Example"],
        );
        const [bob, alice] = pages;
        assert.deepInclude(bob, {
          accountId: BOB,
          status: "pending",
          isInClan: true,
          isOwner: true,
          isClanEditor: false,
          memberCount: 2,
          replaces: "Alice",
          otherOwners: [],
        });
        assert.deepInclude(alice, {
          status: "approved",
          links: { discord: "https://discord.gg/example" },
          isInClan: true,
          isOwner: false,
          isClanEditor: true,
          replaces: null,
          otherOwners: ["Bob"],
        });
        assert.strictEqual(
          String(alice?.updatedAt),
          "2026-01-01 00:00:00.123456",
        );
      }),
    ),
  );

  it.live("say who is banned by the name they had", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        yield* insertPages;
        yield* insert("bans", {
          accountId: ALICE,
          username: "Ex Alice",
          reason: "abuse",
        });
        const bob = yield* pageOf(client, "Bob");
        assert.deepInclude(bob, { bannedName: null, replaces: "Ex Alice" });
        const alice = yield* pageOf(client, "Alice");
        assert.strictEqual(alice.bannedName, "Ex Alice");
      }),
    ),
  );

  it.live("are kept when another one is approved, also to go back to", () =>
    withWorker(({ client, outside }) =>
      Effect.gen(function* () {
        yield* insertPages;
        outside.files.set("clan-images/alice.png", "image");
        const approve = Effect.fnUntraced(function* (username: string) {
          const payload = yield* pageOf(client, username);
          return yield* changesOf(client.clanPages.approve({ payload }));
        });
        const { changes } = yield* approve("Bob");
        const { clan_pages, ...others } = changes;
        assert.deepStrictEqual(others, {});
        const { came = [], went = [] } = clan_pages ?? {};
        assert.sameDeepMembers(
          [...came],
          went.map((page) => ({
            ...page,
            status: page["account_id"] === ALICE ? "replaced" : "approved",
          })),
        );
        assert.deepStrictEqual(yield* statuses, {
          Alice: "replaced",
          Bob: "approved",
          Example: "approved",
        });
        assert.isTrue(outside.files.has("clan-images/alice.png"));

        yield* approve("Alice");
        assert.deepStrictEqual(yield* statuses, {
          Alice: "approved",
          Bob: "replaced",
          Example: "approved",
        });
      }),
    ),
  );

  it.live("still show when the other one isn't approved after all", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* insertPages;
        const payload = yield* pageOf(client, "Bob");
        yield* sql`update clan_pages set status = 'blocked' where account_id = ${BOB}`;
        const { changes } = yield* changesOf(
          Effect.flip(client.clanPages.approve({ payload })),
        );
        assert.deepStrictEqual(changes, {});
      }),
    ),
  );

  it.live("aren't approved when they changed since the page was open", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* insertPages;
        const seen = yield* pageOf(client, "Bob");
        yield* sql`
          update clan_pages set updated_at = now() where account_id = ${BOB}
        `;
        const { changes, result } = yield* changesOf(
          Effect.flip(client.clanPages.approve({ payload: seen })),
        );
        assert.include(result.message, "Nothing was approved.");
        assert.deepStrictEqual(changes, {});
      }),
    ),
  );

  it.live("are approved one at a time for a clan", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* insertPages;
        yield* sql`update clan_pages set status = 'pending'`;
        const versions = [
          yield* pageOf(client, "Alice"),
          yield* pageOf(client, "Bob"),
        ];
        yield* Effect.forEach(
          versions,
          (payload) => client.clanPages.approve({ payload }),
          { concurrency: "unbounded" },
        );
        const { Alice, Bob } = yield* statuses;
        assert.sameMembers([Alice, Bob], ["approved", "replaced"]);
      }),
    ),
  );

  it.live("lose everything on them when they are blocked", () =>
    withWorker(({ client, outside }) =>
      Effect.gen(function* () {
        yield* insertPages;
        for (const name of ["alice.png", "alice.jpg", "bob.png"]) {
          outside.files.set(`clan-images/${name}`, "image");
        }
        const seen = yield* pageOf(client, "Alice");
        const sql = yield* SqlClient.SqlClient;
        yield* sql`
          update clan_pages set updated_at = updated_at + interval '1 second'
          where account_id = ${ALICE}
        `;
        const block = (payload: SeenPage) =>
          client.clanPages.block({ payload });
        const late = yield* changesOf(Effect.flip(block(seen)));
        assert.include(late.result.message, "Nothing was done.");
        assert.deepStrictEqual(late.changes, {});
        assert.strictEqual(outside.files.size, 3);

        const { changes } = yield* changesOf(
          block(yield* pageOf(client, "Alice")),
        );
        const { clan_pages, ...others } = changes;
        assert.deepStrictEqual(others, {});
        assert.strictEqual(clan_pages?.came.length, 1);
        assert.deepInclude(clan_pages?.came[0], {
          account_id: ALICE,
          status: "blocked",
          logo: null,
          banner: null,
          links: {},
        });
        assert.deepStrictEqual(
          [...outside.files.keys()],
          ["clan-images/bob.png"],
        );

        const unblock = (accountId: typeof ALICE) =>
          client.clanPages.unblock({ payload: { accountId } });
        yield* unblock(ALICE);
        assert.strictEqual((yield* statuses)["Alice"], "replaced");
        const { changes: none } = yield* changesOf(
          Effect.all([
            Effect.flip(unblock(BOB)),
            Effect.flip(unblock(accountIdOf("nobody"))),
            Effect.flip(block({ ...seen, accountId: accountIdOf("nobody") })),
          ]),
        );
        assert.deepStrictEqual(none, {});
      }),
    ),
  );
});

it.live("an image of a clan is only ever an image, and stays private", () =>
  withWorker(({ outside, send, token }) =>
    Effect.gen(function* () {
      const file = `${uuid(1)}.png`;
      outside.files.set(`clan-images/${file}`, "<script>").set("alice", "ply");
      const get = (file: string) =>
        send(
          new Request(`${SITE}/api/clan-pages/images/${file}`, {
            headers: { [TOKEN_HEADER]: token },
          }),
        );
      const { headers, status } = yield* get(file);
      assert.strictEqual(status, 200);
      assert.strictEqual(headers.get("content-type"), "image/png");
      assert.strictEqual(headers.get("x-content-type-options"), "nosniff");
      assert.strictEqual(headers.get("cache-control"), "private, max-age=3600");
      assert.strictEqual((yield* get(`${uuid(2)}.png`)).status, 404);
      for (const other of ["..%2Falice", "%2E%2E%2Falice", "alice"]) {
        assert.strictEqual((yield* get(other)).status, 400, other);
      }
    }),
  ),
);
