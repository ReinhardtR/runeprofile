import { assert, it } from "@effect/vitest";
import { Effect, Fiber } from "effect";
import { SqlClient } from "effect/sql";

import { ClanClaims } from "../clans/clan-claims.ts";
import { ClanStaff } from "../clans/clan-staff.ts";
import {
  MEMBERS,
  change,
  insertKnown,
  insertPax,
  ownerOf,
  says,
} from "../testing/clans.ts";
import { asRequest } from "../testing/request.ts";
import { accountIdOf, insertClan } from "../testing/rows.ts";
import { TestLayer, makeSlow, sleep } from "../testing/world.ts";

const claim = (name: string) =>
  ClanClaims.use((claims) => asRequest(claims.claim(accountIdOf(name))));

const withPax = <A, E, R>(test: Effect.Effect<A, E, R>) =>
  Effect.andThen(insertPax, test).pipe(Effect.provide(TestLayer));

it.effect("two who claim a clan at once get one owner, and one claim", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* insertKnown("Mallory", { clanRank: 126 });
    // Both would be proven, when nobody looks at the other one.
    yield* change("Mallory", { days: 31 });
    yield* makeSlow("clans");
    yield* Effect.all([claim("Alice"), claim("Alice"), claim("Mallory")], {
      concurrency: "unbounded",
    });
    assert.strictEqual(yield* ownerOf(), "Alice");
    assert.deepStrictEqual(yield* sql`select account_id from clan_claims`, [
      { accountId: accountIdOf("Mallory") },
    ]);
  }).pipe(withPax),
);

it.effect("a clan that two claims rename at once has one row", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* insertClan("Alice");
    for (const name of ["Alice", ...MEMBERS]) {
      yield* says(name, "Alice", { joinedOn: "2024-03-09" });
      yield* change(name, { clanName: "The Pox" });
      yield* says(name, "Alice", {
        clanName: "The Pox",
        joinedOn: "2024-03-09",
      });
    }
    yield* makeSlow("clans");
    const follow = ClanClaims.use((claims) =>
      asRequest(claims.followRename("The Pox")),
    );
    yield* Effect.all([follow, follow, claim("Alice")], {
      concurrency: "unbounded",
    });
    assert.deepStrictEqual(yield* sql`select name from clans`, [
      { name: "The Pox" },
    ]);
    assert.strictEqual(yield* ownerOf("The Pox"), "Alice");
    assert.lengthOf(yield* sql`select from clan_name_changes`, 1);
  }).pipe(withPax),
);

it.effect("who just lost a clan can't pick staff for it", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const staff = yield* ClanStaff;
    yield* insertClan("Alice");
    const losing = yield* sql`update clans set claimed_at = now()`.pipe(
      Effect.andThen(sleep(300)),
      Effect.andThen(sql`update clans set owner_id = ${accountIdOf("Bob")}`),
      sql.withTransaction,
      Effect.forkChild,
    );
    yield* sleep(100);
    const { _tag } = yield* Effect.flip(staff.add(accountIdOf("Alice"), "Cat"));
    yield* Fiber.join(losing);
    assert.strictEqual(_tag, "NotClanOwner");
    assert.isEmpty(yield* sql`select from clan_staff`);
  }).pipe(withPax),
);
