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

const ALICE = accountIdOf("Alice");

type Client = Worker["Service"]["client"];

const LOOKS = [
  {
    clanName: "The Pax",
    status: "approved",
    logo: "pax.png",
    banner: "pax.jpg",
    links: { discord: "https://discord.gg/example" },
    sponsorId: ALICE,
    patreonUserId: "1",
    updatedAt: "2026-01-02 00:00:00.123456",
  },
  {
    clanName: "Other",
    status: "pending",
    logo: "other.png",
    links: {},
    updatedAt: "2026-01-03 00:00:00.123456",
  },
  {
    clanName: "Down",
    status: "blocked",
    links: {},
    updatedAt: "2026-01-01 00:00:00.123456",
  },
];

/** Alice owns The Pax and pays for its page. Bob is its staff. */
const insertPages = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* insertAccount("Alice", { clanRank: CLAN_OWNER_RANK });
  yield* insertAccount("Bob");
  yield* insert("supporters", {
    accountId: ALICE,
    patreonTier: "clan",
    patreonUserId: "1",
  });
  for (const { clanName, ...look } of LOOKS) {
    const ownerId = clanName === "The Pax" ? ALICE : null;
    const [clan] = yield* sql<{ readonly id: number }>`
      insert into clans ${sql.insert({ name: clanName, ownerId })} returning id
    `;
    yield* insert("clan_looks", { clanId: clan?.id, ...look });
  }
  yield* sql`
    insert into clan_staff (account_id, clan_id)
    select ${accountIdOf("Bob")}, id from clans where name = 'The Pax'
  `;
});

const pageOf = Effect.fnUntraced(function* (client: Client, clanName: string) {
  const pages = yield* client.clanPages.list();
  const page = pages.find((page) => page.clanName === clanName);
  return yield* Effect.fromNullishOr(page).pipe(Effect.orDie);
});

const touch = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    update clan_looks set updated_at = updated_at + interval '1 second'
  `;
});

describe("clan pages", () => {
  it.live("are listed with who runs and pays for them", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        yield* insertPages;
        const pages = yield* client.clanPages.list();
        assert.deepStrictEqual(
          pages.map(({ clanName }) => clanName),
          ["Other", "The Pax", "Down"],
        );
        const [other, pax] = pages;
        assert.deepInclude(other, {
          owner: null,
          sponsor: null,
          staffCount: 0,
          memberCount: 0,
        });
        assert.deepInclude(pax, {
          isClanBlocked: false,
          memberCount: 2,
          staffCount: 1,
          links: { discord: "https://discord.gg/example" },
          updatedAt: "2026-01-02 00:00:00.123456" as SeenPage["updatedAt"],
        });
        assert.strictEqual(pax?.owner?.username, "Alice");
        assert.deepInclude(pax?.sponsor, {
          username: "Alice",
          bannedName: null,
          isInClan: true,
          hasFreeClanPerks: false,
          patreonTier: "clan",
          isPatreonForThis: true,
        });
      }),
    ),
  );

  it.live("say who doesn't pay for them anymore, and who is banned", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* insertPages;
        yield* sql`update clan_looks set patreon_user_id = null`;
        yield* sql`update accounts set clan_name = null`;
        yield* insert("bans", {
          accountId: ALICE,
          username: "Ex Alice",
          reason: "abuse",
        });
        const { owner, sponsor } = yield* pageOf(client, "The Pax");
        assert.strictEqual(owner?.bannedName, "Ex Alice");
        assert.deepInclude(sponsor, {
          bannedName: "Ex Alice",
          isInClan: false,
          isPatreonForThis: false,
        });
      }),
    ),
  );

  it.live("are approved once, as they were on the screen", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        yield* insertPages;
        const approve = (payload: SeenPage) =>
          client.clanPages.approve({ payload });
        const seen = yield* pageOf(client, "Other");
        yield* touch;
        const now = yield* pageOf(client, "Other");
        for (const late of [
          seen,
          { ...now, clanName: "Its old name" },
          { ...now, clanId: 0 },
        ]) {
          const { changes, result } = yield* changesOf(
            Effect.flip(approve(late)),
          );
          assert.include(result.message, "Nothing was approved.");
          assert.deepStrictEqual(changes, {});
        }

        const { changes, result } = yield* changesOf(
          Effect.all(
            [Effect.result(approve(now)), Effect.result(approve(now))],
            { concurrency: "unbounded" },
          ),
        );
        assert.sameMembers(
          result.map(({ _tag }) => _tag),
          ["Success", "Failure"],
        );
        const { clan_looks, ...others } = changes;
        assert.deepStrictEqual(others, {});
        assert.deepStrictEqual(clan_looks?.came, [
          { ...clan_looks?.went[0], status: "approved" },
        ]);
      }),
    ),
  );

  it.live("lose everything on them when they are taken down", () =>
    withWorker(({ client, outside }) =>
      Effect.gen(function* () {
        yield* insertPages;
        for (const name of ["pax.png", "pax.jpg", "other.png"]) {
          outside.files.set(`clan-images/${name}`, "image");
        }
        const block = (payload: SeenPage) =>
          client.clanPages.block({ payload });
        const seen = yield* pageOf(client, "The Pax");
        yield* touch;
        const late = yield* changesOf(Effect.flip(block(seen)));
        assert.include(late.result.message, "Nothing was done.");
        assert.deepStrictEqual(late.changes, {});
        assert.strictEqual(outside.files.size, 3);

        const { changes } = yield* changesOf(
          block(yield* pageOf(client, "The Pax")),
        );
        const { clan_looks, ...others } = changes;
        assert.deepStrictEqual(others, {});
        assert.lengthOf(clan_looks?.came ?? [], 1);
        assert.deepInclude(clan_looks?.came[0], {
          clan_id: seen.clanId,
          status: "blocked",
          logo: null,
          banner: null,
          links: {},
        });
        assert.deepStrictEqual(
          [...outside.files.keys()],
          ["clan-images/other.png"],
        );
      }),
    ),
  );

  it.live("can be made again once they are allowed", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        yield* insertPages;
        const unblock = (payload: SeenPage) =>
          client.clanPages.unblock({ payload });
        const down = yield* pageOf(client, "Down");
        const { changes } = yield* changesOf(unblock(down));
        const { clan_looks, ...others } = changes;
        assert.deepStrictEqual(others, {});
        assert.lengthOf(clan_looks?.went ?? [], 1);
        assert.deepStrictEqual(clan_looks?.came, []);

        const { changes: none } = yield* changesOf(
          Effect.all([
            Effect.flip(unblock(down)),
            Effect.flip(unblock(yield* pageOf(client, "The Pax"))),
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
