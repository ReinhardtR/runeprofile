import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

import { changesOf } from "../testing/changes.ts";
import { accountIdOf, insertAccount, insertItems } from "../testing/rows.ts";
import { withWorker } from "../testing/worker.ts";

const [ALICE, BOB] = [accountIdOf("Alice"), accountIdOf("Bob")];

const insertPlayers = Effect.gen(function* () {
  yield* insertAccount("Alice");
  yield* insertAccount("Bob");
  yield* insertItems("Alice", { 10: 1, 20: 5, 30: 2 });
  yield* insertItems("Bob", { 10: 7 });
});

const itemsOf = Effect.fnUntraced(function* (username: string) {
  const sql = yield* SqlClient.SqlClient;
  const [row] = yield* sql<{ items: object }>`
    select coalesce(json_object_agg(id, quantity), '{}') as items
    from player_items, unnest(ids, quantities) as item(id, quantity)
    where account_id = ${accountIdOf(username)}
  `;
  return row?.items;
});

/** Otherwise their next sync posts what they do have as new. */
const assertComesBackQuietly = ({
  accounts,
  ...others
}: Effect.Success<ReturnType<typeof changesOf>>["changes"]) => {
  assert.deepStrictEqual(Object.keys(others), ["player_items"]);
  assert.deepStrictEqual(accounts?.came, [
    { ...accounts?.went[0], force_resync_items: true },
  ]);
};

describe("the items of a player", () => {
  it.live("are all listed, newest first", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        yield* insertPlayers;
        const items = yield* client.items.list({
          payload: { accountId: ALICE },
        });
        assert.deepStrictEqual(
          items.map(({ id, quantity }) => [id, quantity]),
          [
            [10, 1],
            [20, 5],
            [30, 2],
          ],
        );
        const nobody = yield* client.items.list({
          payload: { accountId: accountIdOf("Nobody") },
        });
        assert.deepStrictEqual(nobody, []);
      }),
    ),
  );
});

describe("changing items", () => {
  it.live("sets a quantity, and zero takes the item away", () =>
    withWorker(({ client, outside }) =>
      Effect.gen(function* () {
        yield* insertPlayers;
        outside.kv.set(`diff:${ALICE}`, "old").set(`diff:${BOB}`, "old");
        const set = (itemId: number, quantity: number) =>
          client.items.setQuantity({
            payload: { accountId: ALICE, itemId, quantity },
          });
        const { changes } = yield* changesOf(set(20, 9));
        const { player_items, ...others } = changes;
        assert.deepStrictEqual(others, {});
        assert.deepStrictEqual(player_items?.came, [
          { ...player_items?.went[0], quantities: [1, 9, 2] },
        ]);
        assert.deepStrictEqual([...outside.kv.keys()], [`diff:${BOB}`]);

        const removed = yield* changesOf(set(20, 0));
        assert.deepStrictEqual(yield* itemsOf("Alice"), { 10: 1, 30: 2 });
        assertComesBackQuietly(removed.changes);
        yield* Effect.flip(set(20, 1));
        assert.deepStrictEqual(yield* itemsOf("Alice"), { 10: 1, 30: 2 });
        assert.deepStrictEqual(yield* itemsOf("Bob"), { 10: 7 });
      }),
    ),
  );

  it.live("takes the chosen ones, or none when one is gone", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        yield* insertPlayers;
        const remove = (...itemIds: [number, ...Array<number>]) =>
          client.items.remove({ payload: { accountId: ALICE, itemIds } });
        const nothing = yield* changesOf(Effect.flip(remove(10, 40)));
        assert.deepStrictEqual(nothing.changes, {});
        const { changes } = yield* changesOf(remove(10, 30));
        assertComesBackQuietly(changes);
        assert.deepStrictEqual(yield* itemsOf("Alice"), { 20: 5 });
        assert.deepStrictEqual(yield* itemsOf("Bob"), { 10: 7 });
      }),
    ),
  );

  it.live("clears all of them, and keeps the row", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        yield* insertPlayers;
        const { changes } = yield* changesOf(
          client.items.clear({ payload: { accountId: ALICE } }),
        );
        assertComesBackQuietly(changes);
        const { player_items } = changes;
        assert.deepStrictEqual(player_items?.came, [
          {
            ...player_items?.went[0],
            ids: [],
            quantities: [],
            logged_at: [],
          },
        ]);
      }),
    ),
  );

  it.live("waits for a sync that is going on", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        yield* insertPlayers;
        const sql = yield* SqlClient.SqlClient;
        yield* Effect.all(
          [
            sql.withTransaction(
              Effect.gen(function* () {
                yield* sql`select from accounts where id = ${ALICE} for update`;
                yield* Effect.sleep("300 millis");
                yield* sql`
                  update player_items set quantities = '{4,4,4}'
                  where account_id = ${ALICE}
                `;
              }),
            ),
            Effect.delay(
              client.items.setQuantity({
                payload: { accountId: ALICE, itemId: 10, quantity: 1 },
              }),
              "100 millis",
            ),
          ],
          { concurrency: "unbounded" },
        );
        assert.deepStrictEqual(yield* itemsOf("Alice"), {
          10: 1,
          20: 4,
          30: 4,
        });
      }),
    ),
  );
});
