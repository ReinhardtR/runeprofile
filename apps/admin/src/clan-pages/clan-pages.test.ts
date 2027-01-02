import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

import { insert } from "@runeprofile/database/testing";
import { CLAN_OWNER_RANK } from "@runeprofile/domain/clan";

import { TOKEN_HEADER } from "../access/check-access.ts";
import type { Outside } from "../testing/bindings.ts";
import { changesOf } from "../testing/changes.ts";
import { refuse } from "../testing/refuse.ts";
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
    approvedAt: "2026-01-02 00:00:00",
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

const clanIdOf = Effect.fnUntraced(function* (name: string) {
  const sql = yield* SqlClient.SqlClient;
  const [clan] = yield* sql<{ readonly id: number }>`
    select id from clans where name = ${name}
  `;
  return yield* Effect.fromNullishOr(clan?.id).pipe(Effect.orDie);
});

/** Alice owns The Pax and pays for its page. Bob is its staff. */
const insertPages = Effect.gen(function* () {
  yield* insertAccount("Alice", { clanRank: CLAN_OWNER_RANK });
  yield* insertAccount("Bob");
  yield* insert("supporters", {
    accountId: ALICE,
    patreonTier: "clan",
    patreonUserId: "1",
  });
  for (const { clanName, ...look } of LOOKS) {
    const ownerId = clanName === "The Pax" ? ALICE : null;
    yield* insert("clans", { name: clanName, ownerId });
    yield* insert("clan_looks", { clanId: yield* clanIdOf(clanName), ...look });
  }
  const clanId = yield* clanIdOf("The Pax");
  yield* insert("clan_sponsors", {
    clanId,
    sponsorId: ALICE,
    patreonUserId: "1",
  });
  yield* insert("clan_staff", { accountId: accountIdOf("Bob"), clanId });
});

/** Another owner of The Pax took the logo off, and has another banner. */
const insertChange = Effect.gen(function* () {
  yield* insertPages;
  yield* insert("clan_looks", {
    clanId: yield* clanIdOf("The Pax"),
    status: "pending",
    logo: "pax.png",
    banner: "new.jpg",
    links: {},
    updatedAt: "2026-02-02 00:00:00.123456",
  });
});

const pageOf = Effect.fnUntraced(function* (
  client: Client,
  clanName: string,
  isChange = false,
) {
  const pages = yield* client.clanPages.list();
  const page = pages.find(
    (page) => page.clanName === clanName && page.isChange === isChange,
  );
  return yield* Effect.fromNullishOr(page).pipe(Effect.orDie);
});

const fillFiles = (outside: Outside) => {
  for (const name of ["pax.png", "pax.jpg", "other.png", "new.jpg"]) {
    outside.files.set(`clan-images/${name}`, "image");
  }
};
const filesOf = (outside: Outside) =>
  [...outside.files.keys()].map((key) => key.replace("clan-images/", ""));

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
        yield* sql`update clan_sponsors set patreon_user_id = null`;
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
          { ...now, id: 0 },
          { ...now, status: "approved" as const },
        ]) {
          const { changes, result } = yield* changesOf(
            Effect.flip(approve(late)),
          );
          assert.include(result.message, "Nothing was done.");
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
          {
            ...clan_looks?.went[0],
            status: "approved",
            // Not when we said yes: an owner since then never made it.
            approved_at: clan_looks?.went[0]?.["updated_at"],
          },
        ]);
      }),
    ),
  );

  it.live("lose everything on them when they are taken down", () =>
    withWorker(({ client, outside }) =>
      Effect.gen(function* () {
        yield* insertPages;
        fillFiles(outside);
        const block = (payload: SeenPage) =>
          client.clanPages.block({ payload });
        const seen = yield* pageOf(client, "The Pax");
        yield* touch;
        const late = yield* changesOf(Effect.flip(block(seen)));
        assert.include(late.result.message, "Nothing was done.");
        assert.deepStrictEqual(late.changes, {});
        assert.strictEqual(outside.files.size, 4);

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
          approved_at: null,
        });
        assert.deepStrictEqual(filesOf(outside), ["other.png", "new.jpg"]);

        const again = yield* changesOf(
          Effect.flip(block(yield* pageOf(client, "The Pax"))),
        );
        assert.deepStrictEqual(again.changes, {});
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

        const block = yield* pageOf(client, "The Pax");
        yield* client.clanPages.block({ payload: block });
        const start = yield* changesOf(
          unblock(yield* pageOf(client, "The Pax")),
        );
        // Whoever makes the next one pays for it.
        assert.sameMembers(Object.keys(start.changes), [
          "clan_looks",
          "clan_sponsors",
        ]);

        const { changes: none } = yield* changesOf(
          Effect.all([
            Effect.flip(unblock(down)),
            Effect.flip(unblock(yield* pageOf(client, "Other"))),
          ]),
        );
        assert.deepStrictEqual(none, {});
      }),
    ),
  );
});

describe("a change that waits while a page shows", () => {
  const withChange = <A, E>(
    test: (
      worker: Worker["Service"],
    ) => Effect.Effect<A, E, SqlClient.SqlClient>,
  ) =>
    withWorker((worker) =>
      Effect.gen(function* () {
        yield* insertChange;
        fillFiles(worker.outside);
        return yield* test(worker);
      }),
    );
  const approve = (client: Client, payload: SeenPage) =>
    client.clanPages.approve({ payload });
  const block = (client: Client, payload: SeenPage) =>
    client.clanPages.block({ payload });

  it.live("is listed next to the one that shows", () =>
    withChange(({ client }) =>
      Effect.gen(function* () {
        const pages = yield* client.clanPages.list();
        assert.deepStrictEqual(
          pages.map(({ clanName, isChange, status }) => [
            clanName,
            status,
            isChange,
          ]),
          [
            ["Other", "pending", false],
            ["The Pax", "pending", true],
            ["The Pax", "approved", false],
            ["Down", "blocked", false],
          ],
        );
      }),
    ),
  );

  it.live("takes its place once it is approved, with its images", () =>
    withChange(({ client, outside }) =>
      Effect.gen(function* () {
        const shown = yield* pageOf(client, "The Pax");
        const change = yield* pageOf(client, "The Pax", true);
        const { changes } = yield* changesOf(approve(client, change));
        const { clan_looks, ...others } = changes;
        assert.deepStrictEqual(others, {});
        assert.sameMembers(clan_looks?.went.map(({ id }) => id) ?? [], [
          shown.id,
          change.id,
        ]);
        assert.lengthOf(clan_looks?.came ?? [], 1);
        assert.deepInclude(clan_looks?.came[0], {
          id: change.id,
          status: "approved",
          logo: "pax.png",
          banner: "new.jpg",
        });
        assert.deepStrictEqual(filesOf(outside), [
          "pax.png",
          "other.png",
          "new.jpg",
        ]);
      }),
    ),
  );

  it.live("goes when it is turned down, and the other one still shows", () =>
    withChange(({ client, outside }) =>
      Effect.gen(function* () {
        const change = yield* pageOf(client, "The Pax", true);
        const { changes, result } = yield* changesOf(
          Effect.all(
            [
              Effect.result(block(client, change)),
              Effect.result(block(client, change)),
            ],
            { concurrency: "unbounded" },
          ),
        );
        assert.sameMembers(
          result.map(({ _tag }) => _tag),
          ["Success", "Failure"],
        );
        const { clan_looks, ...others } = changes;
        assert.deepStrictEqual(others, {});
        assert.deepStrictEqual(clan_looks?.came, []);
        assert.deepStrictEqual(
          clan_looks?.went.map(({ id }) => id),
          [change.id],
        );
        assert.deepStrictEqual(filesOf(outside), [
          "pax.png",
          "pax.jpg",
          "other.png",
        ]);
      }),
    ),
  );

  it.live("goes too when the page is taken down", () =>
    withChange(({ client, outside }) =>
      Effect.gen(function* () {
        const shown = yield* pageOf(client, "The Pax");
        const { changes } = yield* changesOf(block(client, shown));
        const { clan_looks, ...others } = changes;
        assert.deepStrictEqual(others, {});
        assert.lengthOf(clan_looks?.went ?? [], 2);
        assert.lengthOf(clan_looks?.came ?? [], 1);
        assert.deepInclude(clan_looks?.came[0], {
          id: shown.id,
          status: "blocked",
          logo: null,
        });
        assert.deepStrictEqual(filesOf(outside), ["other.png"]);
      }),
    ),
  );

  it.live("changes nothing when it fails halfway", () =>
    withChange(({ client, outside }) =>
      Effect.gen(function* () {
        const change = yield* pageOf(client, "The Pax", true);
        const shown = yield* pageOf(client, "The Pax");
        yield* refuse("clan_looks", "update");
        for (const work of [approve(client, change), block(client, shown)]) {
          const { changes } = yield* changesOf(Effect.exit(work));
          assert.deepStrictEqual(changes, {});
        }
        assert.strictEqual(outside.files.size, 4);
      }),
    ),
  );

  it.live("doesn't wait for us while another clan has the name", () =>
    withChange(({ client }) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const change = yield* pageOf(client, "The Pax", true);
        yield* sql`update clans set name_lost_at = now() where owner_id = ${ALICE}`;
        yield* insert("clans", { name: "The Pax" });
        const pages = yield* client.clanPages.list();
        assert.deepStrictEqual(
          pages.map(({ clanName }) => clanName),
          ["Other", "Down"],
        );
        const { changes } = yield* changesOf(
          Effect.flip(approve(client, change)),
        );
        assert.deepStrictEqual(changes, {});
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
