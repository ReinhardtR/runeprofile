import { assert, it } from "@effect/vitest";
import { Effect, Fiber } from "effect";
import { SqlClient } from "effect/sql";

import { ClanMemberChecks } from "../clans/clan-member-checks.ts";
import { listOf } from "../testing/clan-lists.ts";
import { insertPax } from "../testing/clans.ts";
import { accountIdOf } from "../testing/rows.ts";
import { TestLayer, makeSlow, sleep, sync } from "../testing/world.ts";

const PAX = { name: "The Pax", rank: 1, icon: 1, title: "Member" };
const send = (by: string) =>
  ClanMemberChecks.use((checks) =>
    checks.send(accountIdOf(by), listOf(["Alice", "Bob", "Cat", "Dan", "Eve"])),
  );
const syncFay = (quests = {}) =>
  sync({ id: accountIdOf("Fay"), username: "Fay", clan: PAX, quests });
const isFayInClan = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql`
    select from accounts where username = 'Fay' and clan_name = 'The Pax'
  `;
  return rows.length === 1;
});

/** One more list without Fay, and she is out. */
const withTwoLists = <A, E, R>(test: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* insertPax;
    yield* syncFay();
    yield* sql`update accounts set updated_at = now() - interval '2 days'`;
    yield* sql`
      update clan_reports set first_reported_at = now() - interval '60 days'
    `;
    yield* send("Alice");
    yield* send("Bob");
    yield* sql`
      update clan_member_checks set taken_at = taken_at - interval '25 hours'
    `;
    return yield* test;
  }).pipe(Effect.provide(TestLayer));

it.effect("who syncs while the last list removes them stays", () =>
  Effect.gen(function* () {
    yield* makeSlow("clan_member_checks");
    const sending = yield* Effect.forkChild(send("Cat"));
    yield* sleep(200);
    yield* syncFay();
    assert.deepStrictEqual(yield* Fiber.join(sending), {
      missing: 1,
      removed: 0,
    });
    assert.isTrue(yield* isFayInClan);
  }).pipe(withTwoLists),
);

it.effect("who is saving a sync when the last list arrives stays", () =>
  Effect.gen(function* () {
    yield* makeSlow("player_quests");
    const saving = yield* Effect.forkChild(syncFay({ 1: 2 }));
    yield* sleep(200);
    assert.deepStrictEqual(yield* send("Cat"), { missing: 1, removed: 0 });
    yield* Fiber.join(saving);
    assert.isTrue(yield* isFayInClan);
  }).pipe(withTwoLists),
);

it.effect("two last lists at once remove someone", () =>
  Effect.gen(function* () {
    yield* makeSlow("clan_member_checks");
    yield* Effect.all([send("Cat"), send("Dan")], { concurrency: "unbounded" });
    assert.isFalse(yield* isFayInClan);
  }).pipe(withTwoLists),
);
