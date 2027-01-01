import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

import { insert } from "@runeprofile/database/testing";
import { CLAN_OWNER_RANK } from "@runeprofile/domain/clan";

import { Timestamp } from "../api/timestamp.ts";
import { changesOf } from "../testing/changes.ts";
import { accountIdOf, insertAccount } from "../testing/rows.ts";
import { type Worker, withWorker } from "../testing/worker.ts";

const [ALICE, BOB] = [accountIdOf("Alice"), accountIdOf("Bob")];
const payload = { name: "THE PAX" };
const PAX = { clanName: "The Pax" };
const owner = { clanRank: CLAN_OWNER_RANK };

type Client = Worker["Service"]["client"];

const insertClan = Effect.fnUntraced(function* (
  name: string,
  ownerId: string | null,
) {
  const sql = yield* SqlClient.SqlClient;
  const [clan] = yield* sql<{ readonly id: number }>`
    insert into clans ${sql.insert({
      name,
      ownerId,
      claimedAt: ownerId && "2026-01-01 00:00:00",
    })} returning id
  `;
  return clan?.id ?? 0;
});

/** Bob has The Pax, with Carol as staff, and Alice claimed it too. */
const insertPax = Effect.gen(function* () {
  yield* insertAccount("Alice", owner);
  yield* insertAccount("Bob", owner);
  yield* insertAccount("Carol");
  const clanId = yield* insertClan("The Pax", BOB);
  yield* insert("clan_staff", { accountId: accountIdOf("Carol"), clanId });
  yield* insert("clan_claims", {
    accountId: ALICE,
    clanId,
    createdAt: "2026-01-02 03:04:05.123456",
  });
  return clanId;
});

/** As the button sends it: all that was on the screen. */
const grantOf = Effect.fnUntraced(function* (
  client: Client,
  username = "Alice",
) {
  const accountId = accountIdOf(username);
  const clan = yield* client.clanOwners.find({ payload });
  const evidence = yield* client.clanOwners.check({
    payload: { ...PAX, accountId },
  });
  const ownerId = clan.owner?.accountId ?? null;
  return { payload: { ...PAX, accountId, ownerId, evidence } };
});

const refuse = Effect.fnUntraced(function* (table: string, event: string) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    create function refuse() returns trigger language plpgsql
    as $$ begin raise exception 'gone'; end $$
  `;
  yield* sql`
    create trigger refuse before ${sql.literal(event)} on ${sql(table)}
    for each row execute function refuse()
  `;
});

describe("who runs a clan", () => {
  it.live("is found with who else could, whatever the case of its name", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        const clanId = yield* insertPax;
        yield* insertAccount("Dan", owner);
        yield* insertAccount("Zed", { ...owner, clanName: "Other" });
        yield* insertClan("Other", ALICE);
        yield* insert("clan_rosters", {
          clanId,
          members: "[]",
          titles: "{}",
          takenAt: "2026-01-03 00:00:00",
        });
        const clan = yield* client.clanOwners.find({ payload });
        const { candidates, staff, ...rest } = clan;
        assert.deepInclude(rest, {
          clanId,
          name: "The Pax",
          claimedAt: Timestamp.make("2026-01-01 00:00:00"),
          blockedAt: null,
          listedAt: Timestamp.make("2026-01-03 00:00:00"),
        });
        assert.deepInclude(clan.owner, { accountId: BOB, isGameOwner: true });
        assert.deepStrictEqual(
          staff.map(({ username }) => username),
          ["Carol"],
        );
        const [alice, dan] = candidates;
        assert.lengthOf(candidates, 2);
        assert.deepInclude(alice, {
          username: "Alice",
          isGameOwner: true,
          memberCount: 4,
          owns: "Other",
          claim: {
            status: "pending",
            createdAt: Timestamp.make("2026-01-02 03:04:05.123456"),
          },
        });
        assert.deepInclude(dan, { username: "Dan", owns: null, claim: null });
      }),
    ),
  );

  it.live("is nobody for a clan that nobody claimed", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        yield* insertAccount("Alice", owner);
        const clan = yield* client.clanOwners.find({ payload });
        assert.deepInclude(clan, {
          clanId: null,
          name: "The Pax",
          owner: null,
          staff: [],
        });
        assert.deepStrictEqual(
          clan.candidates.map(({ username }) => username),
          ["Alice"],
        );
        const nothing = yield* client.clanOwners.find({
          payload: { name: "Nothing" },
        });
        assert.deepInclude(nothing, { name: "Nothing", candidates: [] });
      }),
    ),
  );

  it.live("lists claims with why they can't be granted", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* insertPax;
        const first = Effect.map(
          client.clanOwners.listClaims(),
          ([claim]) => claim,
        );
        assert.deepInclude(yield* first, {
          username: "Alice",
          clanName: "The Pax",
          isGameOwner: true,
          isClanBlocked: false,
        });
        yield* insert("bans", {
          accountId: ALICE,
          username: "Ex Alice",
          reason: "abuse",
        });
        yield* sql`update clans set blocked_at = '2026-01-04 00:00:00'`;
        assert.deepInclude(yield* first, {
          bannedName: "Ex Alice",
          isGameOwner: false,
          isClanBlocked: true,
        });
        assert.deepStrictEqual(
          (yield* client.clanOwners.listBlocked()).map(
            ({ blockedAt, memberCount, name }) => [
              name,
              String(blockedAt),
              memberCount,
            ],
          ),
          [["The Pax", "2026-01-04 00:00:00", 3]],
        );
      }),
    ),
  );
});

describe("giving a clan to someone", () => {
  it.live("changes its owner, and nothing else", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        yield* insertPax;
        const grant = yield* grantOf(client);
        const { changes } = yield* changesOf(client.clanOwners.give(grant));
        const { clan_claims, clans, ...others } = changes;
        assert.deepStrictEqual(others, {});
        assert.lengthOf(clan_claims?.went ?? [], 1);
        assert.deepStrictEqual(clan_claims?.came, []);
        assert.deepStrictEqual(clans?.came, [
          {
            ...clans?.went[0],
            owner_id: ALICE,
            claimed_at: clans?.came[0]?.["claimed_at"],
          },
        ]);
      }),
    ),
  );

  it.live("does nothing when something changed since the page was open", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* insertPax;
        const grant = yield* grantOf(client);
        for (const change of [
          // Someone else says to own it too.
          insertAccount("Dan", owner),
          sql`update clans set owner_id = null`,
          sql`update clans set owner_id = ${BOB}, blocked_at = now()`,
          sql`update accounts set clan_rank = 1 where id = ${ALICE}`,
        ]) {
          yield* change;
          const { changes, result } = yield* changesOf(
            Effect.flip(client.clanOwners.give(grant)),
          );
          assert.strictEqual(result._tag, "NotDone");
          assert.deepStrictEqual(changes, {});
        }
      }),
    ),
  );

  it.live("happens once for a double click, and after a lost answer", () =>
    withWorker(({ client, outside }) =>
      Effect.gen(function* () {
        yield* insertPax;
        const grant = yield* grantOf(client);
        const attempts = yield* Effect.forEach(
          [1, 2],
          () => Effect.result(client.clanOwners.give(grant)),
          { concurrency: "unbounded" },
        );
        assert.sameMembers(
          attempts.map(({ _tag }) => _tag),
          ["Success", "Failure"],
        );

        const back = yield* grantOf(client, "Bob");
        outside.losesAnswers = true;
        const lost = yield* Effect.flip(client.clanOwners.give(back));
        assert.strictEqual(lost._tag, "MaybeDone");
        outside.losesAnswers = false;
        const { changes } = yield* changesOf(
          Effect.flip(client.clanOwners.give(back)),
        );
        assert.deepStrictEqual(changes, {});
      }),
    ),
  );

  it.live("changes nothing when it fails halfway", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        yield* insertPax;
        const grant = yield* grantOf(client);
        yield* refuse("clan_claims", "delete");
        const { changes, result } = yield* changesOf(
          Effect.flip(client.clanOwners.give(grant)),
        );
        assert.strictEqual(result._tag, "MaybeDone");
        assert.deepStrictEqual(changes, {});
      }),
    ),
  );
});

describe("turning down a claim", () => {
  it.live("keeps it, so that it can't be made again", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        yield* insertPax;
        const { candidates } = yield* client.clanOwners.find({ payload });
        const createdAt = candidates[0]?.claim?.createdAt ?? "";
        const deny = (createdAt: string) =>
          client.clanOwners.deny({
            payload: { ...PAX, accountId: ALICE, createdAt },
          });
        yield* Effect.flip(deny("2026-01-02 03:04:05"));
        const { changes } = yield* changesOf(deny(createdAt));
        const { clan_claims, ...others } = changes;
        assert.deepStrictEqual(others, {});
        assert.deepStrictEqual(clan_claims?.came, [
          { ...clan_claims?.went[0], status: "denied" },
        ]);
        const again = yield* changesOf(Effect.flip(deny(createdAt)));
        assert.deepStrictEqual(again.changes, {});
      }),
    ),
  );
});

describe("taking a clan back", () => {
  const takeBack = (client: Client, ownerId = BOB) =>
    client.clanOwners.takeBack({ payload: { ...PAX, ownerId } });

  it.live("leaves the clan, its page and other clans alone", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        const clanId = yield* insertPax;
        yield* insert("clan_looks", { clanId, sponsorId: BOB });
        yield* insertAccount("Zed", { clanName: "Other" });
        yield* insert("clan_staff", {
          accountId: accountIdOf("Zed"),
          clanId: yield* insertClan("Other", null),
        });
        yield* Effect.flip(takeBack(client, ALICE));
        const { changes } = yield* changesOf(takeBack(client));
        const { clan_claims, clan_staff, clans, ...others } = changes;
        assert.deepStrictEqual(others, {});
        assert.deepStrictEqual(clans?.came, [
          { ...clans?.went[0], owner_id: null, claimed_at: null },
        ]);
        assert.deepStrictEqual(
          clan_staff?.went.map((row) => row["account_id"]),
          [accountIdOf("Carol")],
        );
        assert.deepStrictEqual(clan_claims?.went, []);
        assert.lengthOf(clan_claims?.came ?? [], 1);
        assert.deepInclude(clan_claims?.came[0], {
          account_id: BOB,
          status: "denied",
        });
        const again = yield* changesOf(Effect.flip(takeBack(client)));
        assert.deepStrictEqual(again.changes, {});
      }),
    ),
  );

  it.live("changes nothing when it fails halfway", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        yield* insertPax;
        yield* refuse("clan_staff", "delete");
        const { changes } = yield* changesOf(Effect.flip(takeBack(client)));
        assert.deepStrictEqual(changes, {});
      }),
    ),
  );
});

describe("blocking a clan", () => {
  it.live("deletes nothing, and can be undone", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        const clanId = yield* insertPax;
        const setBlocked = (isBlocked: boolean) =>
          client.clanOwners.setBlocked({
            payload: { ...PAX, clanId, isBlocked },
          });
        const { changes } = yield* changesOf(setBlocked(true));
        const { clans, ...others } = changes;
        assert.deepStrictEqual(others, {});
        assert.deepStrictEqual(clans?.went, [
          { ...clans?.came[0], blocked_at: null },
        ]);
        const again = yield* changesOf(Effect.flip(setBlocked(true)));
        assert.deepStrictEqual(again.changes, {});
        const undone = yield* changesOf(setBlocked(false));
        assert.deepStrictEqual(undone.changes["clans"]?.came, clans?.went);
      }),
    ),
  );

  it.live("does nothing once the clan has another name", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* insertPax;
        const { clanId } = yield* client.clanOwners.find({ payload });
        yield* sql`update clans set name = 'The Pox'`;
        const { changes } = yield* changesOf(
          Effect.flip(
            client.clanOwners.setBlocked({
              payload: { ...PAX, clanId, isBlocked: true },
            }),
          ),
        );
        assert.deepStrictEqual(changes, {});
      }),
    ),
  );
});
