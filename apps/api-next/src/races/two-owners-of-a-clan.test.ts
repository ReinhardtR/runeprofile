import { assert, it } from "@effect/vitest";
import { Effect, Exit, Fiber } from "effect";
import { SqlClient } from "effect/sql";

import { insert } from "@runeprofile/database/testing";

import { ClanDecisions } from "../admin/clan-decisions.ts";
import { ClanClaims } from "../clans/clan-claims.ts";
import { ClanPages } from "../clans/clan-pages.ts";
import { ClanStaff } from "../clans/clan-staff.ts";
import {
  MEMBERS,
  change,
  insertKnown,
  insertPax,
  ownerOf,
  says,
} from "../testing/clans.ts";
import { contentOf, fillClan } from "../testing/filled-clan.ts";
import { asRequest } from "../testing/request.ts";
import {
  accountIdOf,
  insertClan,
  insertLook,
  insertStaff,
} from "../testing/rows.ts";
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

it.effect("a page saved while a claim is on its way isn't of who claims", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const pages = yield* ClanPages;
    yield* insertKnown("Zed");
    yield* says("Zed", "Alice");
    yield* insertStaff("Zed", yield* insertLook("Zed"));
    yield* insert("supporters", {
      accountId: accountIdOf("Zed"),
      hasFreeClanPerks: true,
    });
    yield* sql`update clan_looks set status = 'pending', approved_at = null`;
    yield* makeSlow("clans");
    const claiming = yield* Effect.forkChild(claim("Alice"));
    yield* sleep(200);
    yield* asRequest(
      pages.save(accountIdOf("Zed"), { links: {}, moves: false }),
    );
    yield* Fiber.join(claiming);
    assert.strictEqual(yield* ownerOf(), "Alice");
    assert.deepStrictEqual(
      yield* sql`
        select updated_at >= claimed_at as is_theirs
        from clan_looks join clans on clans.id = clan_id
      `,
      [{ isTheirs: false }],
    );
  }).pipe(withPax),
);

it.effect("a claim isn't turned down while it gets the clan", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const decisions = yield* ClanDecisions;
    yield* sql`delete from clan_reports where account_id = ${accountIdOf("Bob")}`;
    yield* claim("Alice");
    assert.isNull(yield* ownerOf());
    const [claimed] = yield* sql<{ readonly createdAt: string }>`
      select created_at::text from clan_claims
    `;
    yield* says("Bob", "Alice");
    // Becoming the owner waits for this.
    const holding = yield* sql`
      select from accounts where id = ${accountIdOf("Alice")} for update
    `.pipe(Effect.andThen(sleep(600)), sql.withTransaction, Effect.forkChild);
    yield* sleep(100);
    const claiming = yield* Effect.forkChild(claim("Alice"));
    yield* sleep(200);
    const denied = yield* Effect.exit(
      decisions.deny({
        accountId: accountIdOf("Alice"),
        clanName: "The Pax",
        createdAt: claimed?.createdAt ?? "",
      }),
    );
    yield* Fiber.join(holding);
    yield* Fiber.join(claiming);
    assert.isTrue(Exit.isFailure(denied));
    assert.strictEqual(yield* ownerOf(), "Alice");
  }).pipe(Effect.provide(ClanDecisions.layer), withPax),
);

it.effect("clans that want each other's name don't wait for each other", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const clans = ["The Pax", "The Pox", "The Pix"];
    const owners = ["Alice", "Zed", "Mia"];
    const joinedOn = "2024-03-09";
    const contents = new Map<number, unknown>();
    for (const [n, owner] of owners.entries()) {
      const clanName = clans[n] ?? "";
      const friends = [1, 2, 3, 4, 5].map((friend) => `${owner} ${friend}`);
      if (owner !== "Alice") yield* insertKnown(owner, { clanRank: 126 });
      for (const friend of friends) yield* insertKnown(friend);
      const { clanId } = yield* fillClan(clanName, {
        owner,
        staff: `${owner} 1`,
      });
      contents.set(clanId, yield* contentOf(clanId));
      // Each has the name of the next one now.
      const next = clans[(n + 1) % clans.length] ?? "";
      for (const name of [owner, ...friends]) {
        yield* says(name, owner, { clanName, joinedOn, daysAgo: 2 });
        yield* change(name, { clanName: next });
        yield* says(name, owner, { clanName: next, joinedOn });
      }
    }
    // Nobody of before is there to object.
    for (const name of MEMBERS) yield* change(name, { clanName: "Other" });
    yield* makeSlow("clans");
    const take = (owner: string, n: number) =>
      ClanDecisions.use((decisions) =>
        Effect.gen(function* () {
          const clanName = clans[(n + 1) % clans.length] ?? "";
          const accountId = accountIdOf(owner);
          const evidence = yield* decisions.check({ accountId, clanName });
          const ownerId = accountIdOf(owners[(n + 1) % owners.length] ?? "");
          yield* decisions.give({ accountId, clanName, ownerId, evidence });
        }),
      );
    const isBroken = <A, E, R>(work: Effect.Effect<A, E, R>) =>
      Effect.map(Effect.exit(work), Exit.hasDies);
    const broken = yield* Effect.all(
      owners.flatMap((owner, n) => [
        isBroken(claim(owner)),
        isBroken(take(owner, n)),
      ]),
      { concurrency: "unbounded" },
    );
    assert.notInclude(broken, true);
    const names = yield* sql<{ readonly name: string }>`
      select name from clans where name_lost_at is null
    `;
    assert.lengthOf(new Set(names.map(({ name }) => name)), names.length);
    for (const [clanId, before] of contents) {
      const { parts } = yield* contentOf(clanId);
      assert.deepStrictEqual(parts, (before as { parts: typeof parts }).parts);
    }
  }).pipe(Effect.provide(ClanDecisions.layer), withPax),
);
