import { assert, it } from "@effect/vitest";
import { Effect, Fiber, Option } from "effect";
import { SqlClient } from "effect/sql";

import { insert } from "@runeprofile/database/testing";

import { accountIdOf, insertMember } from "../testing/rows.ts";
import { TestLayer, sleep } from "../testing/world.ts";
import { ClanAccess } from "./clan-access.ts";

const roleOf = (name: string) =>
  ClanAccess.use((access) => access.find(accountIdOf(name))).pipe(
    Effect.map(Option.map(({ role }) => role)),
    Effect.map(Option.getOrNull),
  );

const change = Effect.fnUntraced(function* (
  name: string,
  columns: Record<string, unknown>,
) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    update accounts set ${sql.update(columns)} where id = ${accountIdOf(name)}
  `;
});

/** Alice has the clan, Bob is staff. */
const withClan = <A, E, R>(test: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* insertMember("Alice", { clanRank: 126 });
    yield* insertMember("Bob");
    yield* insertMember("Carol");
    yield* insert("clans", { name: "the pax", ownerId: accountIdOf("Alice") });
    yield* sql`
      insert into clan_staff (account_id, clan_id)
      select ${accountIdOf("Bob")}, id from clans
    `;
    return yield* test;
  }).pipe(Effect.provide(TestLayer));

it.effect("is for the owner and the staff of a clan", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const access = yield* ClanAccess;
    const [clan] = yield* sql<{ readonly id: number }>`select id from clans`;
    const found = yield* access.find(accountIdOf("Alice"));
    assert.deepStrictEqual(Option.getOrNull(found), {
      clanId: clan?.id ?? 0,
      clanName: "The Pax",
      role: "owner",
    });
    assert.strictEqual(yield* roleOf("Bob"), "staff");
    assert.isNull(yield* roleOf("Carol"));
    assert.isNull(yield* roleOf("Nobody"));
  }).pipe(withClan),
);

it.effect("isn't for someone who only says that they own it", () =>
  Effect.gen(function* () {
    yield* change("Carol", { clanRank: 126 });
    assert.isNull(yield* roleOf("Carol"));
  }).pipe(withClan),
);

it.effect("ends with the rank of the owner, or when they leave", () =>
  Effect.gen(function* () {
    yield* change("Alice", { clanRank: 125 });
    assert.isNull(yield* roleOf("Alice"));
    for (const clanName of ["Other", "", null]) {
      yield* change("Alice", { clanRank: 126, clanName });
      yield* change("Bob", { clanName });
      assert.isNull(yield* roleOf("Alice"));
      assert.isNull(yield* roleOf("Bob"));
    }
    yield* change("Bob", { clanName: "THE PAX" });
    assert.strictEqual(yield* roleOf("Bob"), "staff");
  }).pipe(withClan),
);

it.effect("ends with a ban, or when we block the clan", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* insert("bans", {
      accountId: accountIdOf("Bob"),
      username: "Bob",
      reason: "Cheating",
    });
    assert.isNull(yield* roleOf("Bob"));
    yield* sql`update clans set blocked_at = now()`;
    assert.isNull(yield* roleOf("Alice"));
  }).pipe(withClan),
);

it.effect("waits for whoever is changing the clan", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const access = yield* ClanAccess;
    const removing = yield* sql`update clans set claimed_at = now()`.pipe(
      Effect.andThen(sleep(300)),
      Effect.andThen(sql`delete from clan_staff`),
      sql.withTransaction,
      Effect.forkChild,
    );
    yield* sleep(100);
    assert.strictEqual(yield* roleOf("Bob"), "staff");
    const locked = yield* sql.withTransaction(access.lock(accountIdOf("Bob")));
    assert.isTrue(Option.isNone(locked));
    yield* Fiber.join(removing);
    const owner = yield* sql.withTransaction(access.lock(accountIdOf("Alice")));
    assert.strictEqual(Option.getOrNull(owner)?.role, "owner");
    assert.isTrue(Option.isNone(yield* access.lock(accountIdOf("Carol"))));
  }).pipe(withClan),
);
