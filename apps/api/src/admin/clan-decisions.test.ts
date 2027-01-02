import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer, Struct } from "effect";
import { SqlClient } from "effect/sql";

import type { AccountId } from "@runeprofile/domain/account";

import { ClanAccess } from "../clans/clan-access.ts";
import * as ClanClaimsSql from "../clans/clan-claims-sql.ts";
import { ClanClaims } from "../clans/clan-claims.ts";
import { ClanStaff } from "../clans/clan-staff.ts";
import { ClanSyncs } from "../clans/clan-syncs.ts";
import { listOf } from "../testing/clan-lists.ts";
import {
  MEMBERS,
  ban,
  change,
  insertKnown,
  insertPax,
  ownerOf,
  says,
} from "../testing/clans.ts";
import { clanNames, contentOf, fillClan } from "../testing/filled-clan.ts";
import { asRequest } from "../testing/request.ts";
import { accountIdOf, insertClan, insertStaff } from "../testing/rows.ts";
import { tagOf } from "../testing/tag-of.ts";
import { TestLayer } from "../testing/world.ts";
import { ClanDecisions } from "./clan-decisions.ts";

const clanName = "The Pax";
const [ALICE, MALLORY] = [accountIdOf("Alice"), accountIdOf("Mallory")];
const Live = ClanDecisions.layer.pipe(Layer.provideMerge(TestLayer));

/** Alice owns The Pax in the game, and Mallory says so too. */
const withPax = <A, E, R>(test: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    yield* insertPax;
    yield* insertKnown("Mallory", { clanRank: 126 });
    return yield* test;
  }).pipe(Effect.provide(Live));

const claim = (name: string) =>
  ClanClaims.use((claims) => asRequest(claims.claim(accountIdOf(name))));
const check = (name: string, clan = clanName) =>
  ClanDecisions.use((decisions) =>
    decisions.check({ accountId: accountIdOf(name), clanName: clan }),
  );
const roleOf = (name: string) =>
  ClanAccess.use((access) =>
    Effect.map(access.find(accountIdOf(name)), (found) =>
      found._tag === "Some" ? found.value.role : null,
    ),
  );
const give = Effect.fnUntraced(function* (
  name: string,
  ownerId: AccountId | null,
  more: object = {},
) {
  const now = yield* check(name);
  const decisions = yield* ClanDecisions;
  yield* decisions.give({
    accountId: accountIdOf(name),
    clanName,
    ownerId,
    evidence: Struct.assign(now, more),
  });
});
const takeBack = (ownerId: AccountId) =>
  ClanDecisions.use((decisions) => decisions.takeBack({ clanName, ownerId }));
const setBlocked = (isBlocked: boolean, clanId: number | null = null) =>
  ClanDecisions.use((decisions) =>
    decisions.setBlocked({ clanId, clanName, isBlocked }),
  );
const claimOf = Effect.fnUntraced(function* (name: string) {
  const sql = yield* SqlClient.SqlClient;
  const [found] = yield* sql<{ status: string; createdAt: string }>`
    select status, created_at::text from clan_claims
    where account_id = ${accountIdOf(name)}
  `;
  return found;
});
const deny = Effect.fnUntraced(function* (name: string, createdAt?: string) {
  const found = yield* claimOf(name);
  const decisions = yield* ClanDecisions;
  yield* decisions.deny({
    accountId: accountIdOf(name),
    clanName,
    createdAt: createdAt ?? found?.createdAt ?? "2026-01-01 12:00:00",
  });
});
/** Undefined when it worked. */
const why = <A, E extends { readonly message: string }, R>(
  work: Effect.Effect<A, E, R>,
) =>
  work.pipe(
    Effect.as(undefined),
    Effect.catch((error) => Effect.succeed((error as E).message)),
  );

describe("deciding on a claim", () => {
  it.effect("shows what speaks for and against someone", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* check("Alice"), {
        isKnownPlayer: true,
        agree: 5,
        disagree: 0,
        silent: 1,
        silentStaff: 0,
        otherOwners: ["Mallory"],
        named: [],
        clanId: null,
        renamedFrom: null,
        isNameInUse: false,
      });
      assert.deepInclude(yield* check("Mallory", "the pax"), {
        agree: 0,
        disagree: 6,
        otherOwners: ["Alice"],
        named: [{ name: "alice", members: 6 }],
      });
      yield* ban("Mallory");
      for (const [name, clan] of [
        ["Bob", clanName],
        ["Alice", "Other"],
        ["Mallory", clanName],
        ["Nobody", clanName],
      ] as const) {
        assert.strictEqual(
          yield* why(check(name, clan)),
          `They don't have the owner's rank in ${clan} anymore.`,
        );
      }
    }).pipe(withPax),
  );

  it.effect("gives them the clan, once", () =>
    Effect.gen(function* () {
      yield* claim("Alice");
      assert.strictEqual((yield* claimOf("Alice"))?.status, "pending");
      yield* give("Alice", null);
      assert.strictEqual(yield* ownerOf(), "Alice");
      assert.strictEqual(yield* roleOf("Alice"), "owner");
      assert.isUndefined(yield* claimOf("Alice"));
      for (const seen of [null, ALICE]) {
        assert.strictEqual(
          yield* why(give("Alice", seen)),
          "The owner of The Pax changed since you looked. Nothing was done.",
        );
      }
    }).pipe(withPax),
  );

  it.effect("does nothing when less speaks for them than it did", () =>
    Effect.gen(function* () {
      const changed =
        "What speaks for and against them changed since you looked. Nothing was done.";
      for (const seen of [
        { agree: 6 },
        { otherOwners: [] },
        { renamedFrom: "Other" },
      ]) {
        assert.strictEqual(yield* why(give("Alice", null, seen)), changed);
      }
      assert.strictEqual(
        yield* why(give("Mallory", null, { disagree: 5 })),
        changed,
      );
      // Not even a clan that we know nothing of yet.
      assert.isUndefined(yield* ownerOf());
      yield* give("Alice", null, { agree: 4, otherOwners: ["Mallory", "Zed"] });
      assert.strictEqual(yield* ownerOf(), "Alice");
    }).pipe(withPax),
  );

  it.effect("gives it to one of two at the same time", () =>
    Effect.gen(function* () {
      const reasons = yield* Effect.all(
        [why(give("Alice", null)), why(give("Mallory", null))],
        { concurrency: "unbounded" },
      );
      assert.lengthOf(
        reasons.filter((reason) => reason === undefined),
        1,
      );
      assert.strictEqual(
        yield* ownerOf(),
        reasons[0] === undefined ? "Alice" : "Mallory",
      );
    }).pipe(withPax),
  );

  it.effect("turns them down for good, unless it is given to them", () =>
    Effect.gen(function* () {
      yield* claim("Alice");
      const changed = "This claim changed since you looked. Nothing was done.";
      assert.strictEqual(
        yield* why(deny("Alice", "2026-01-01 12:00:00")),
        changed,
      );
      assert.strictEqual((yield* claimOf("Alice"))?.status, "pending");
      yield* deny("Alice");
      assert.strictEqual(yield* why(deny("Alice")), changed);
      assert.strictEqual(yield* why(deny("Bob")), changed);

      yield* change("Mallory", { clanRank: 1 });
      yield* claim("Alice");
      assert.isNull(yield* ownerOf());
      yield* give("Alice", null);
      assert.strictEqual(yield* ownerOf(), "Alice");
    }).pipe(withPax),
  );

  it.effect("gives the clan that they have its new name", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const id = yield* insertClan("Alice");
      const joined = { joinedOn: "2024-03-09" };
      yield* says("Alice", "Alice", joined);
      yield* change("Alice", { clanName: "The Pox" });
      yield* says("Alice", "Alice", { clanName: "The Pox", ...joined });
      const evidence = yield* check("Alice", "The Pox");
      assert.deepInclude(evidence, { agree: 0, renamedFrom: clanName });
      const grant = {
        accountId: ALICE,
        clanName: "The Pox",
        ownerId: null,
        evidence,
      };
      const decisions = yield* ClanDecisions;
      yield* decisions.give(grant);
      assert.deepStrictEqual(yield* sql`select id, name from clans`, [
        { id, name: "The Pox" },
      ]);
      assert.strictEqual(yield* roleOf("Alice"), "owner");
    }).pipe(withPax),
  );
});

describe("a clan that someone else has", () => {
  const withMallory = <A, E, R>(test: Effect.Effect<A, E, R>) =>
    Effect.gen(function* () {
      yield* insertStaff("Bob", yield* insertClan("Mallory"));
      return yield* test;
    }).pipe(withPax);

  it.effect("can be handed over, with its staff", () =>
    Effect.gen(function* () {
      yield* give("Alice", MALLORY);
      assert.strictEqual(yield* ownerOf(), "Alice");
      assert.isNull(yield* roleOf("Mallory"));
      assert.strictEqual(yield* roleOf("Bob"), "staff");
    }).pipe(withMallory),
  );

  it.effect("can be taken back, with what came from them", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const other = yield* insertClan(null, "Other");
      yield* insertKnown("Zed", { clanName: "Other" });
      yield* insertStaff("Zed", other);
      const syncs = yield* ClanSyncs;
      const names = ["Alice", "Mallory", ...MEMBERS];
      yield* syncs.send(MALLORY, listOf(names));
      const { waiting } = yield* syncs.overview(MALLORY);
      yield* syncs.confirm(MALLORY, waiting?.id ?? 0);
      yield* syncs.send(MALLORY, listOf(["Mallory"]));

      const late = yield* why(takeBack(ALICE));
      assert.include(late, "Nothing was done.");
      assert.strictEqual(yield* ownerOf(), "Mallory");
      yield* takeBack(MALLORY);
      assert.isNull(yield* ownerOf());
      assert.isNull(yield* roleOf("Mallory"));
      assert.isNull(yield* roleOf("Bob"));
      assert.strictEqual(yield* roleOf("Zed"), "staff");
      assert.isEmpty(
        yield* sql`select from clan_rosters where undone_at is null`,
      );
      assert.isEmpty(
        yield* sql`select from clan_syncs where status = 'waiting'`,
      );
      assert.include(yield* why(takeBack(MALLORY)), "Nothing was done.");

      // Also once all members say that it is theirs.
      yield* change("Alice", { clanRank: 1 });
      for (const name of ["Alice", ...MEMBERS]) yield* says(name, "Mallory");
      yield* claim("Mallory");
      assert.isNull(yield* ownerOf());
      const staff = yield* ClanStaff;
      assert.deepInclude(yield* staff.management(MALLORY), {
        claim: "denied",
        canClaim: false,
      });
    }).pipe(withMallory),
  );

  it.effect("is free for a clan with that name once it's taken back", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const syncs = yield* ClanSyncs;
      yield* syncs.send(MALLORY, listOf(["Alice", "Mallory", ...MEMBERS]));
      const { waiting } = yield* syncs.overview(MALLORY);
      yield* syncs.confirm(MALLORY, waiting?.id ?? 0);
      assert.isEmpty(yield* sql`select from clan_syncs`);
      const queries = yield* ClanClaimsSql.make;
      const [clan] = yield* sql<{ id: number }>`select id from clans`;
      const id = clan?.id ?? 0;
      assert.deepStrictEqual(yield* queries.isInUse(id), { isInUse: true });
      yield* takeBack(MALLORY);
      assert.deepStrictEqual(yield* queries.isInUse(id), { isInUse: false });
    }).pipe(withMallory),
  );

  it.effect("isn't taken from who got it meanwhile", () =>
    Effect.gen(function* () {
      const [given, taken] = yield* Effect.all(
        [why(give("Alice", MALLORY)), why(takeBack(MALLORY))],
        { concurrency: "unbounded" },
      );
      assert.lengthOf(
        [given, taken].filter((reason) => reason === undefined),
        1,
      );
      assert.strictEqual(
        yield* ownerOf(),
        given === undefined ? "Alice" : null,
      );
    }).pipe(withMallory),
  );

  it.effect("has nobody to run it while it is blocked", () =>
    Effect.gen(function* () {
      yield* setBlocked(true);
      assert.strictEqual(
        yield* why(setBlocked(true)),
        "The Pax is blocked already.",
      );
      for (const name of ["Mallory", "Bob"]) {
        assert.isNull(yield* roleOf(name));
      }
      assert.strictEqual(yield* tagOf(claim("Alice")), "ClanBlocked");
      assert.strictEqual(
        yield* why(give("Alice", MALLORY)),
        "The Pax is blocked, so nobody can own it.",
      );
      yield* setBlocked(false);
      assert.strictEqual(
        yield* why(setBlocked(false)),
        "The Pax isn't blocked anymore.",
      );
      assert.strictEqual(yield* roleOf("Mallory"), "owner");
      assert.strictEqual(yield* roleOf("Bob"), "staff");
    }).pipe(withMallory),
  );

  it.effect("isn't blocked by a name that it doesn't have anymore", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const clanId = yield* insertClan();
      yield* sql`update clans set name = 'The Pox'`;
      assert.strictEqual(
        yield* why(setBlocked(true, clanId)),
        "That clan isn't called The Pax anymore. Nothing was done.",
      );
      assert.deepStrictEqual(yield* sql`select name, blocked_at from clans`, [
        { name: "The Pox", blockedAt: null },
      ]);
    }).pipe(withMallory),
  );
});

describe("a name that two clans have", () => {
  const joined = { joinedOn: "2024-03-09" };

  /** Alice's clan is called The Pox now. Zed still owns the one here. */
  const withConflict = <A, E, R>(
    test: (ids: {
      readonly pax: number;
      readonly pox: number;
    }) => Effect.Effect<A, E, R>,
  ) =>
    Effect.gen(function* () {
      yield* insertKnown("Alice", { clanRank: 126 });
      yield* insertKnown("Bob");
      yield* insertKnown("Zed", { clanName: "The Pox", clanRank: 126 });
      yield* insertKnown("Yan", { clanName: "The Pox" });
      yield* says("Alice", "Alice", joined);
      const pax = yield* fillClan("The Pax", { owner: "Alice", staff: "Bob" });
      const pox = yield* fillClan("The Pox", { owner: "Zed", staff: "Yan" });
      yield* change("Alice", { clanName: "The Pox" });
      yield* says("Alice", "Alice", { clanName: "The Pox", ...joined });
      yield* claim("Alice");
      return yield* test({ pax: pax.clanId, pox: pox.clanId });
    }).pipe(Effect.provide(Live));

  const ZED = accountIdOf("Zed");
  const giveName = Effect.fnUntraced(function* (more: object = {}) {
    const evidence = yield* check("Alice", "The Pox");
    const decisions = yield* ClanDecisions;
    yield* decisions.give({
      accountId: ALICE,
      clanName: "The Pox",
      ownerId: ZED,
      evidence: Struct.assign(evidence, more),
    });
  });
  const giveNameBack = (clanId: number, name = "The Pox") =>
    ClanDecisions.use((decisions) =>
      decisions.giveNameBack({ clanId, clanName: name }),
    );
  const TAKEN = "Another clan is called The Pox now. Nothing was done.";
  const CHANGED = "This clan changed since you looked. Nothing was done.";

  it.effect("goes to the other one when we say so, and nothing else", () =>
    withConflict(
      Effect.fnUntraced(function* ({ pax, pox }) {
        const both = Effect.all([contentOf(pax), contentOf(pox)]);
        assert.deepInclude(yield* check("Alice", "The Pox"), {
          clanId: pox,
          renamedFrom: "The Pax",
          isNameInUse: true,
        });
        const changed =
          "What speaks for and against them changed since you looked. Nothing was done.";
        for (const seen of [
          { clanId: pax },
          { renamedFrom: null },
          { isNameInUse: false },
          { silent: 0 },
        ]) {
          assert.strictEqual(yield* why(giveName(seen)), changed);
        }
        assert.deepStrictEqual(yield* clanNames, ["The Pax", "The Pox"]);

        const [before, after] = [
          yield* both,
          yield* Effect.andThen(giveName(), both),
        ];
        assert.deepStrictEqual(yield* clanNames, ["The Pox", "The Pox (lost)"]);
        assert.deepStrictEqual(after[0], before[0]);
        assert.deepStrictEqual(after[1]?.parts, before[1]?.parts);
        // Only the claim that we said yes to is gone.
        assert.lengthOf(before[1]?.claims ?? [], 2);
        assert.lengthOf(after[1]?.claims ?? [], 1);
        assert.strictEqual(yield* roleOf("Alice"), "owner");
        for (const name of ["Zed", "Yan"]) {
          assert.isNull(yield* roleOf(name));
        }
      }),
    ),
  );

  it.effect("can go to a clan that we blocked, which stays blocked", () =>
    withConflict(
      Effect.fnUntraced(function* ({ pax }) {
        const sql = yield* SqlClient.SqlClient;
        yield* sql`update clans set blocked_at = now() where id = ${pax}`;
        yield* giveName();
        assert.deepStrictEqual(yield* clanNames, ["The Pox", "The Pox (lost)"]);
        assert.isNull(yield* roleOf("Alice"));
      }),
    ),
  );

  it.effect("can come from a clan that we blocked", () =>
    withConflict(
      Effect.fnUntraced(function* ({ pox }) {
        const sql = yield* SqlClient.SqlClient;
        yield* sql`update clans set blocked_at = now() where id = ${pox}`;
        yield* giveName();
        assert.strictEqual(yield* roleOf("Alice"), "owner");
        assert.deepStrictEqual(
          yield* sql`select id from clans where blocked_at is not null`,
          [{ id: pox }],
        );
      }),
    ),
  );

  it.effect("goes back when it is free, and only then", () =>
    withConflict(
      Effect.fnUntraced(function* ({ pax, pox }) {
        const sql = yield* SqlClient.SqlClient;
        assert.strictEqual(yield* why(giveNameBack(pox)), CHANGED);
        yield* giveName();
        assert.strictEqual(yield* why(giveNameBack(pax)), CHANGED);
        assert.strictEqual(yield* why(giveNameBack(pox)), TAKEN);
        assert.strictEqual(yield* why(giveNameBack(pox, "Other")), CHANGED);
        assert.deepStrictEqual(yield* clanNames, ["The Pox", "The Pox (lost)"]);

        yield* sql`update clans set name = 'The Pix' where id = ${pax}`;
        // Who waits for the name doesn't have it yet.
        yield* insertKnown("Mallory", { clanName: "The Pox", clanRank: 126 });
        yield* claim("Mallory");
        const before = yield* contentOf(pox);
        const reasons = yield* Effect.all(
          [why(giveNameBack(pox)), why(giveNameBack(pox))],
          { concurrency: "unbounded" },
        );
        assert.sameMembers(reasons, [undefined, CHANGED]);
        assert.deepStrictEqual(yield* clanNames, ["The Pix", "The Pox"]);
        const after = yield* contentOf(pox);
        assert.deepStrictEqual(after.parts, before.parts);
        assert.strictEqual(yield* roleOf("Zed"), "owner");
        assert.strictEqual(yield* roleOf("Yan"), "staff");
        assert.strictEqual((yield* claimOf("Mallory"))?.status, "pending");
      }),
    ),
  );

  it.effect("keeps our no for who claimed it", () =>
    withConflict(
      Effect.fnUntraced(function* () {
        const found = yield* claimOf("Alice");
        const decisions = yield* ClanDecisions;
        yield* decisions.deny({
          accountId: ALICE,
          clanName: "The Pox",
          createdAt: found?.createdAt ?? "",
        });
        yield* change("Zed", { clanRank: 1, days: 40 });
        yield* change("Yan", { days: 40 });
        for (const name of MEMBERS.filter((name) => name !== "Bob")) {
          yield* insertKnown(name, { clanName: "The Pox" });
        }
        yield* change("Bob", { clanName: "The Pox" });
        for (const name of MEMBERS) {
          yield* says(name, "Alice", { clanName: "The Pox", ...joined });
        }
        yield* claim("Alice");
        assert.deepStrictEqual(yield* clanNames, ["The Pax", "The Pox"]);
      }),
    ),
  );
});
