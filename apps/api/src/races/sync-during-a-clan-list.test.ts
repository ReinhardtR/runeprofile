import { assert, it } from "@effect/vitest";
import { Effect, Fiber } from "effect";
import { SqlClient } from "effect/sql";

import { ClanSyncs } from "../clans/clan-syncs.ts";
import { listOf } from "../testing/clan-lists.ts";
import { insertPax } from "../testing/clans.ts";
import { accountIdOf, insertClan, insertMember } from "../testing/rows.ts";
import { ME, TestLayer, makeSlow, sleep, sync } from "../testing/world.ts";

const ALICE = accountIdOf("Alice");
const EVERYONE = ["Alice", "Bob", "Cat", "Dan", "Eve", "Fay"];
const PAX = { name: "The Pax", rank: 5, icon: 50, title: "Captain" };
const NO_CLAN = { name: "", rank: -1, icon: -1, title: "" };

const myClan = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const [me] = yield* sql<{ readonly clanName: string | null }>`
    select clan_name from accounts where id = ${ME}
  `;
  return me?.clanName;
});

/** The clan has a list where everyone is on. */
const withClan = <A, E, R>(test: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const syncs = yield* ClanSyncs;
    yield* insertPax;
    yield* insertClan("Alice");
    yield* insertMember("Me");
    yield* syncs.send(ALICE, listOf([...EVERYONE, "Me"]));
    const { waiting } = yield* syncs.overview(ALICE);
    yield* syncs.confirm(ALICE, waiting?.id ?? 0);
    return yield* test;
  }).pipe(Effect.provide(TestLayer));

it.effect("who syncs while a list removes them is back in the clan", () =>
  Effect.gen(function* () {
    const syncs = yield* ClanSyncs;
    yield* makeSlow("clan_rosters");
    const sending = yield* Effect.forkChild(
      syncs.send(ALICE, listOf(EVERYONE)),
    );
    yield* sleep(200);
    yield* sync({ clan: PAX });
    assert.deepInclude(yield* Fiber.join(sending), {
      result: "applied",
      leavers: 1,
    });
    assert.strictEqual(yield* myClan, "The Pax");
  }).pipe(withClan),
);

it.effect("who leaves while a list has them doesn't come back", () =>
  Effect.gen(function* () {
    const syncs = yield* ClanSyncs;
    const list = listOf([...EVERYONE, "Me"], { ranks: { Me: 5 } });
    yield* makeSlow("clan_rosters");
    const sending = yield* Effect.forkChild(syncs.send(ALICE, list));
    yield* sleep(200);
    yield* sync({ clan: NO_CLAN });
    yield* Fiber.join(sending);
    assert.isNull(yield* myClan);

    const { history } = yield* syncs.overview(ALICE);
    yield* syncs.undo(ALICE, history[0]?.id ?? 0);
    assert.isNull(yield* myClan);
  }).pipe(withClan),
);

it.effect("who is saving a sync is left alone by a list", () =>
  Effect.gen(function* () {
    const syncs = yield* ClanSyncs;
    yield* sync({ skills: { Attack: 1_000_000 } });
    yield* makeSlow("player_quests");
    const saving = yield* Effect.forkChild(
      sync({ clan: NO_CLAN, quests: { 1: 2 } }),
    );
    yield* sleep(200);
    yield* syncs.send(ALICE, listOf([...EVERYONE, "Me"], { ranks: { Me: 5 } }));
    yield* Fiber.join(saving);
    assert.isNull(yield* myClan);
  }).pipe(withClan),
);
