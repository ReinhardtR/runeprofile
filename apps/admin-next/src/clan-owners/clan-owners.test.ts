import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

import { insert } from "@runeprofile/database/testing";
import { CLAN_OWNER_RANK } from "@runeprofile/domain/clan";

import { Timestamp } from "../api/timestamp.ts";
import { changesOf } from "../testing/changes.ts";
import { refuse } from "../testing/refuse.ts";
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
          isGivenByTime: false,
          blockedAt: null,
          listedAt: Timestamp.make("2026-01-03 00:00:00"),
        });
        assert.deepInclude(clan.owner, {
          accountId: BOB,
          isGameOwner: true,
          claimedAt: Timestamp.make("2026-01-01 00:00:00"),
        });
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

describe("a clan that lost its name to another one", () => {
  /** Bob had The Pax first. The one of Alice has the name now. */
  const insertTwo = Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const lostId = yield* insertPax;
    yield* sql`update clans set name_lost_at = '2026-01-05 00:00:00'`;
    yield* insertClan("The Pax", ALICE);
    return lostId;
  });

  it.live("is nowhere but in a list of its own", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const lostId = yield* insertTwo;
        yield* insert("competitions", {
          clanId: lostId,
          title: "Of Bob",
          metrics: [1],
          startsAt: "2026-01-01 00:00:00",
          endsAt: "2026-01-02 00:00:00",
        });
        const clan = yield* client.clanOwners.find({ payload });
        assert.notStrictEqual(clan.clanId, lostId);
        assert.strictEqual(clan.owner?.username, "Alice");
        assert.deepStrictEqual(clan.staff, []);
        assert.deepStrictEqual(
          clan.candidates.map(({ claim, owner, owns, username }) => [
            username,
            claim,
            owner?.username,
            owns,
          ]),
          [["Bob", null, "Alice", "The Pax"]],
        );
        assert.deepStrictEqual(yield* client.clanOwners.listClaims(), []);
        assert.deepStrictEqual(
          yield* client.competitions.list({ payload }),
          [],
        );
        const [lost, ...others] = yield* client.clanOwners.listNameless();
        assert.deepStrictEqual(others, []);
        assert.deepInclude(lost, {
          clanId: lostId,
          name: "The Pax",
          lostAt: Timestamp.make("2026-01-05 00:00:00"),
          isNameFree: false,
          isBlocked: false,
        });
        assert.strictEqual(lost?.owner?.username, "Bob");

        yield* sql`update clans set blocked_at = now() where id = ${lostId}`;
        assert.deepStrictEqual(yield* client.clanOwners.listBlocked(), []);
      }),
    ),
  );

  it.live("gets it back once, and only when it is free", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const clanId = yield* insertTwo;
        const giveBack = (clanName = "The Pax") =>
          client.clanOwners.giveNameBack({ payload: { clanId, clanName } });
        for (const late of [giveBack(), giveBack("The Pox")]) {
          const { changes, result } = yield* changesOf(Effect.flip(late));
          assert.strictEqual(result._tag, "NotDone");
          assert.deepStrictEqual(changes, {});
        }
        yield* sql`update clans set name = 'The Pox' where owner_id = ${ALICE}`;
        const [lost] = yield* client.clanOwners.listNameless();
        assert.isTrue(lost?.isNameFree);
        const { changes, result } = yield* changesOf(
          Effect.all([Effect.result(giveBack()), Effect.result(giveBack())], {
            concurrency: "unbounded",
          }),
        );
        assert.sameMembers(
          result.map(({ _tag }) => _tag),
          ["Success", "Failure"],
        );
        const { clans, ...others } = changes;
        assert.deepStrictEqual(others, {});
        assert.deepStrictEqual(clans?.came, [
          { ...clans?.went[0], name_lost_at: null, given_by: "admin" },
        ]);
        assert.deepStrictEqual(yield* client.clanOwners.listNameless(), []);
      }),
    ),
  );

  it.live("doesn't get it back halfway", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const clanId = yield* insertTwo;
        yield* sql`update clans set name = 'The Pox' where owner_id = ${ALICE}`;
        yield* refuse("clans", "update");
        const { changes, result } = yield* changesOf(
          Effect.flip(
            client.clanOwners.giveNameBack({
              payload: { clanId, clanName: "The Pax" },
            }),
          ),
        );
        assert.strictEqual(result._tag, "MaybeDone");
        assert.deepStrictEqual(changes, {});
      }),
    ),
  );
});

describe("a clan that went to who claimed it a month ago", () => {
  it.live("is listed until we take it back", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const clanId = yield* insertPax;
        yield* insertClan("Other", ALICE);
        assert.deepStrictEqual(yield* client.clanOwners.listGiven(), []);
        yield* sql`update clans set given_by = 'time' where id = ${clanId}`;
        yield* sql`update clans set given_by = 'members' where id <> ${clanId}`;
        const given = Effect.map(client.clanOwners.listGiven(), (clans) =>
          clans.map(({ givenAt, memberCount, name, owner }) => [
            name,
            owner.username,
            String(givenAt),
            memberCount,
          ]),
        );
        assert.deepStrictEqual(yield* given, [
          ["The Pax", "Bob", "2026-01-01 00:00:00", 3],
        ]);
        assert.isTrue(
          (yield* client.clanOwners.find({ payload })).isGivenByTime,
        );
        // It was Bob's already, and only its name went by itself.
        yield* insert("clan_name_changes", {
          clanId,
          oldName: "The Pox",
          newName: "The Pax",
          changedAt: "2026-02-01 00:00:00",
        });
        assert.strictEqual((yield* given)[0]?.[2], "2026-02-01 00:00:00");

        yield* client.clanOwners.takeBack({
          payload: { ...PAX, ownerId: BOB },
        });
        assert.deepStrictEqual(yield* given, []);
      }),
    ),
  );
});

describe("giving a clan to someone", () => {
  it.live(
    "gives the one they have the name, and the other one stays whole",
    () =>
      withWorker(({ client }) =>
        Effect.gen(function* () {
          const sql = yield* SqlClient.SqlClient;
          const clanId = yield* insertPax;
          const ownId = yield* insertClan("The Pox", ALICE);
          yield* insert("clan_looks", { clanId, status: "approved" });
          for (const [clanName, reportedAt] of [
            ["The Pox", "2026-01-01 00:00:00"],
            ["The Pax", "2026-02-01 00:00:00"],
          ]) {
            yield* insert("clan_reports", {
              accountId: ALICE,
              clanName,
              joinedOn: "2025-01-01",
              reportedAt,
            });
          }
          const grant = yield* grantOf(client);
          assert.deepInclude(grant.payload.evidence, {
            renamedFrom: "The Pox",
            isNameInUse: true,
          });
          const { changes } = yield* changesOf(client.clanOwners.give(grant));
          const { clan_claims, clan_name_changes, clans, ...others } = changes;
          assert.deepStrictEqual(others, {});
          assert.lengthOf(clan_claims?.went ?? [], 1);
          assert.lengthOf(clan_name_changes?.came ?? [], 1);
          const names = yield* sql`
          select id, name, owner_id, name_lost_at is null as has_name
          from clans order by id
        `;
          assert.deepStrictEqual(names, [
            { id: clanId, name: "The Pax", ownerId: BOB, hasName: false },
            { id: ownId, name: "The Pax", ownerId: ALICE, hasName: true },
          ]);
          assert.lengthOf(clans?.came ?? [], 2);
        }),
      ),
  );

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
            given_by: "admin",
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
        yield* insert("clan_looks", { clanId });
        yield* insert("clan_sponsors", { clanId, sponsorId: BOB });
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
          {
            ...clans?.went[0],
            owner_id: null,
            owner_left_at: clans?.came[0]?.["owner_left_at"],
            claimed_at: null,
          },
        ]);
        assert.isNotNull(clans?.came[0]?.["owner_left_at"]);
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
