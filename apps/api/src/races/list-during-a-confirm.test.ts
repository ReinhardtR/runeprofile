import { assert, it } from "@effect/vitest";
import { Effect, Fiber } from "effect";
import { SqlClient } from "effect/sql";

import { ClanSyncs } from "../clans/clan-syncs.ts";
import { listOf } from "../testing/clan-lists.ts";
import { insertPax } from "../testing/clans.ts";
import { accountIdOf, insertClan, insertStaff } from "../testing/rows.ts";
import { tagOf } from "../testing/tag-of.ts";
import { TestLayer, makeSlow, sleep } from "../testing/world.ts";

const send = (by: string, names: ReadonlyArray<string>) =>
  ClanSyncs.use((syncs) => syncs.send(accountIdOf(by), listOf(names)));
const waitingId = ClanSyncs.use((syncs) =>
  syncs.overview(accountIdOf("Alice")),
).pipe(Effect.map(({ waiting }) => waiting?.id ?? 0));
const confirm = (id: number) =>
  ClanSyncs.use((syncs) => syncs.confirm(accountIdOf("Alice"), id));

const members = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ readonly username: string }>`
    select username from accounts where clan_name = 'The Pax' order by username
  `;
  return rows.map(({ username }) => username);
});

/** Alice has a list waiting that removes everyone after Cat. */
const withWaiting = <A, E, R>(test: (id: number) => Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    yield* insertPax;
    yield* insertStaff("Bob", yield* insertClan("Alice"));
    yield* send("Alice", ["Alice", "Bob", "Cat"]);
    return yield* test(yield* waitingId);
  }).pipe(Effect.provide(TestLayer));

it.effect("a list that arrives first is not the one they said yes to", () =>
  withWaiting(
    Effect.fnUntraced(function* (id) {
      const all = ["Alice", "Bob", "Cat", "Dan", "Eve", "Fay"];
      yield* makeSlow("clan_syncs");
      const sending = yield* Effect.forkChild(send("Bob", all));
      yield* sleep(200);
      assert.strictEqual(yield* tagOf(confirm(id)), "ClanSyncGone");
      assert.strictEqual((yield* Fiber.join(sending)).result, "waiting");
      assert.deepStrictEqual(yield* members, all);
    }),
  ),
);

it.effect("a list that arrives during a yes comes after it", () =>
  withWaiting(
    Effect.fnUntraced(function* (id) {
      yield* makeSlow("clan_rosters");
      const confirming = yield* Effect.forkChild(confirm(id));
      yield* sleep(200);
      const sent = yield* send("Bob", ["Alice", "Bob"]);
      yield* Fiber.join(confirming);
      assert.deepInclude(sent, { result: "applied", leavers: 1 });
      assert.deepStrictEqual(yield* members, ["Alice", "Bob"]);
    }),
  ),
);

it.effect("two who say yes at once apply it once", () =>
  withWaiting(
    Effect.fnUntraced(function* (id) {
      const sql = yield* SqlClient.SqlClient;
      yield* makeSlow("clan_rosters");
      const once = Effect.match(confirm(id), {
        onSuccess: () => "done",
        onFailure: ({ _tag }) => _tag,
      });
      const ends = yield* Effect.all([once, once], {
        concurrency: "unbounded",
      });
      assert.sameMembers(ends, ["done", "ClanSyncGone"]);
      assert.lengthOf(yield* sql`select from clan_syncs`, 1);
      assert.deepStrictEqual(yield* members, ["Alice", "Bob", "Cat"]);
    }),
  ),
);
