import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { SqlClient, type SqlError } from "effect/sql";

import { insert } from "@runeprofile/database/testing";

import { ClanDecisions } from "../admin/clan-decisions.ts";
import { Players } from "../players/players.ts";
import {
  MEMBERS,
  ban,
  change,
  insertKnown,
  insertPax,
  ownerOf,
  says,
} from "../testing/clans.ts";
import { clanNames, fillClan } from "../testing/filled-clan.ts";
import { asRequest } from "../testing/request.ts";
import {
  accountIdOf,
  insertClan,
  insertLook,
  insertStaff,
} from "../testing/rows.ts";
import { TestLayer, World, whileNewsIsDown } from "../testing/world.ts";
import { ClanClaims } from "./clan-claims.ts";

const ALICE = accountIdOf("Alice");
const Live = ClanDecisions.layer.pipe(Layer.provideMerge(TestLayer));

const claim = (name: string) =>
  ClanClaims.use((claims) => asRequest(claims.claim(accountIdOf(name))));
const giveUndisputed = ClanClaims.use((claims) => claims.giveUndisputed);
const wait = (days: number) =>
  SqlClient.SqlClient.use(
    (sql) => sql`
      update clan_claims
      set created_at = created_at - ${`${days} days`}::interval
    `,
  );
const howGiven = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const clans = yield* sql<{ readonly givenBy: string | null }>`
    select given_by from clans where owner_id = ${ALICE}
  `;
  return clans.map(({ givenBy }) => givenBy);
});

/** Alice waits for The Pax, as one member too few says that it's hers. */
const withClaim = <A, E, R>(test: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* insertPax;
    yield* sql`delete from clan_reports where account_id = ${accountIdOf("Bob")}`;
    yield* claim("Alice");
    assert.isNull(yield* ownerOf());
    return yield* test;
  }).pipe(Effect.provide(Live));

describe("a claim that waits for a month", () => {
  it.effect("gets the clan by itself, and we hear of it", () =>
    Effect.gen(function* () {
      const { news } = yield* World;
      const sql = yield* SqlClient.SqlClient;
      yield* wait(29);
      yield* giveUndisputed;
      assert.isNull(yield* ownerOf());
      assert.lengthOf(news, 1);

      yield* wait(2);
      yield* giveUndisputed;
      assert.strictEqual(yield* ownerOf(), "Alice");
      assert.deepStrictEqual(yield* howGiven, ["time"]);
      assert.isEmpty(yield* sql`select from clan_claims`);
      assert.deepInclude(news[1], {
        title: "A clan went to who claimed it a month ago",
        fields: [
          { name: "Clan", value: "The Pax" },
          { name: "Owner", value: "Alice" },
        ],
      });
      yield* giveUndisputed;
      assert.lengthOf(news, 2);
    }).pipe(withClaim),
  );

  it.effect("gets it too while our Discord is down", () =>
    Effect.gen(function* () {
      yield* wait(31);
      yield* whileNewsIsDown(giveUndisputed);
      assert.strictEqual(yield* ownerOf(), "Alice");
    }).pipe(withClaim),
  );

  it.effect("doesn't get it with a second profile after our no", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const players = yield* Players;
      const decisions = yield* ClanDecisions;
      const claims = sql<{ readonly status: string; readonly at: string }>`
        select status, created_at::text as at from clan_claims
      `;
      const [first] = yield* claims;
      yield* decisions.deny({
        accountId: ALICE,
        clanName: "The Pax",
        createdAt: first?.at ?? "",
      });
      yield* asRequest(players.remove(ALICE));
      yield* sql`delete from clan_reports`;
      yield* insertKnown("Mallory", { clanRank: 126 });
      yield* claim("Mallory");
      yield* wait(31);
      yield* giveUndisputed;
      assert.isNull(yield* ownerOf());

      // Nor with the same one, whoever says that it's theirs.
      yield* asRequest(players.remove(accountIdOf("Mallory")));
      yield* insertKnown("Alice", { clanRank: 126 });
      for (const name of MEMBERS) yield* says(name, "Alice");
      yield* claim("Alice");
      assert.isNull(yield* ownerOf());
      assert.deepStrictEqual(
        (yield* claims).map(({ status }) => status),
        ["denied"],
      );
    }).pipe(withClaim),
  );

  it.effect("doesn't get it again after we took it back", () =>
    Effect.gen(function* () {
      const decisions = yield* ClanDecisions;
      yield* wait(31);
      yield* giveUndisputed;
      yield* decisions.takeBack({ clanName: "The Pax", ownerId: ALICE });
      yield* wait(31);
      yield* giveUndisputed;
      yield* claim("Alice");
      assert.isNull(yield* ownerOf());
    }).pipe(withClaim),
  );

  const claimedBy = (name: string, status: string) =>
    Effect.gen(function* () {
      yield* insertKnown(name);
      yield* insert("clan_claims", {
        accountId: accountIdOf(name),
        clanId: yield* insertClan(),
        status,
      });
    });

  const staffTakenOff = (status: string) =>
    Effect.flatMap(insertClan(), (clanId) =>
      insert("clan_syncs", {
        clanId,
        status,
        changes: [{ after: null }],
        removedStaff: [accountIdOf("Cat")],
        takenAt: "now",
        appliedAt: "now",
      }),
    );

  it.effect.each<
    readonly [
      string,
      (
        sql: SqlClient.SqlClient,
      ) => Effect.Effect<unknown, SqlError.SqlError, SqlClient.SqlClient>,
    ]
  >([
    [
      "we turned it down",
      (sql) => sql`update clan_claims set status = 'denied'`,
    ],
    ["someone else waits for it", () => claimedBy("Mallory", "pending")],
    ["we turned someone else down", () => claimedBy("Mallory", "denied")],
    ["a member says that it's someone else's", () => says("Bob", "Zed")],
    [
      "someone who a list took off says that",
      () =>
        Effect.andThen(says("Bob", "Zed"), change("Bob", { clanName: null })),
    ],
    ["another has the owner's rank", () => change("Bob", { clanRank: 126 })],
    ["we blocked the clan", (sql) => sql`update clans set blocked_at = now()`],
    [
      "they didn't sync for a month",
      (sql) => sql`
        update accounts set updated_at = now() - interval '31 days'
        where id = ${ALICE}
      `,
    ],
    ["they aren't the owner anymore", () => change("Alice", { clanRank: 125 })],
    ["they left", () => change("Alice", { clanName: "Other" })],
    ["they don't share their clan", () => change("Alice", { clanName: null })],
    ["they are banned", () => ban("Alice")],
    [
      "they took this name lately",
      () =>
        insert("name_changes", {
          accountId: ALICE,
          oldName: "Zed",
          newName: "Alice",
        }),
    ],
    [
      "someone else runs it",
      () =>
        Effect.flatMap(insertClan(), (clanId) => insertStaff("Cat", clanId)),
    ],
    ["a list took staff off", () => staffTakenOff("applied")],
    ["a list took staff off, and was undone", () => staffTakenOff("undone")],
    ["someone else owns it", () => insertClan("Bob")],
    ["they have another clan", () => insertClan("Alice", "Other")],
  ])("waits longer when %s", ([, happens]) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const { news } = yield* World;
      yield* happens(sql);
      const before = yield* sql`select * from clans order by id`;
      yield* wait(31);
      yield* giveUndisputed;
      assert.deepStrictEqual(
        yield* sql`select * from clans order by id`,
        before,
      );
      assert.lengthOf(news, 1);
    }).pipe(withClaim),
  );

  const ZED = accountIdOf("Zed");
  it.effect.each<
    readonly [
      string,
      Effect.Effect<
        void,
        never,
        ClanClaims | ClanDecisions | Players | SqlClient.SqlClient
      >,
    ]
  >([
    [
      "deleted their profile",
      Players.use((players) => asRequest(players.remove(ZED))).pipe(
        Effect.orDie,
      ),
    ],
    [
      "got another clan",
      ClanClaims.use((claims) =>
        Effect.flatMap(claims.lock("Other", { ownerId: ZED }), ({ clan }) =>
          claims.give(clan, ZED, "admin"),
        ),
      ),
    ],
    [
      "lost it to us",
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const decisions = yield* ClanDecisions;
        yield* decisions.takeBack({ clanName: "The Pax", ownerId: ZED });
        yield* sql`delete from clan_claims where account_id = ${ZED}`;
      }).pipe(Effect.orDie),
    ],
  ])("waits for a month after the owner %s", ([, happens]) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const leftFor = (days: number) => sql`
        update clans
        set owner_left_at = owner_left_at - ${`${days} days`}::interval
      `;
      yield* insertKnown("Zed", { clanName: "Other", clanRank: 126 });
      yield* insertClan("Zed");
      yield* wait(31);
      yield* happens;
      yield* giveUndisputed;
      assert.isNull(yield* ownerOf());
      yield* leftFor(29);
      yield* giveUndisputed;
      assert.isNull(yield* ownerOf());
      yield* leftFor(2);
      yield* giveUndisputed;
      assert.strictEqual(yield* ownerOf(), "Alice");
    }).pipe(withClaim),
  );

  it.effect("gets a clan whose staff are all gone, as it is", () =>
    Effect.gen(function* () {
      yield* insertLook("Cat", { links: { website: "https://pax.com/" } });
      const clanId = yield* insertClan();
      yield* insertStaff("Cat", clanId);
      yield* change("Cat", { clanName: "Other" });
      yield* wait(31);
      yield* giveUndisputed;
      assert.strictEqual(yield* ownerOf(), "Alice");
    }).pipe(withClaim),
  );
});

describe("a renamed clan that waits for a month", () => {
  const joined = { joinedOn: "2024-03-09" };
  const withRenamed = <A, E, R>(test: Effect.Effect<A, E, R>) =>
    Effect.gen(function* () {
      yield* insertKnown("Alice", { clanName: "The Pox", clanRank: 126 });
      yield* says("Alice", "Alice", joined);
      yield* says("Alice", "Alice", { clanName: "The Pox", ...joined });
      yield* insertClan("Alice");
      return yield* test;
    }).pipe(Effect.provide(Live));

  it.effect("gets a name that no other clan here has", () =>
    Effect.gen(function* () {
      yield* claim("Alice");
      yield* wait(31);
      yield* giveUndisputed;
      assert.deepStrictEqual(yield* clanNames, ["The Pox"]);
      assert.deepStrictEqual(yield* howGiven, ["time"]);
    }).pipe(withRenamed),
  );

  it.effect("never takes the name of another clan", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* insertKnown("Zed", { clanName: "The Pox" });
      yield* insertKnown("Yan", { clanName: "The Pox" });
      const { clanId } = yield* fillClan("The Pox", {
        owner: "Zed",
        staff: "Yan",
      });
      yield* sql`delete from clan_claims`;
      yield* sql`update clans set owner_id = null where id = ${clanId}`;
      for (const name of ["Zed", "Yan"]) yield* change(name, { days: 40 });
      yield* claim("Alice");
      yield* wait(31);
      yield* giveUndisputed;
      assert.deepStrictEqual(yield* clanNames, ["The Pax", "The Pox"]);
    }).pipe(withRenamed),
  );

  it.effect("waits for us when we blocked it", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`update clans set blocked_at = now()`;
      yield* claim("Alice");
      yield* wait(31);
      yield* giveUndisputed;
      assert.deepStrictEqual(yield* clanNames, ["The Pax", "The Pox"]);
    }).pipe(withRenamed),
  );
});
