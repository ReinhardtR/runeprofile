import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

import { insert } from "@runeprofile/database/testing";

import { changesOf } from "../testing/changes.ts";
import {
  accountIdOf,
  insertAccount,
  insertItems,
  uuid,
} from "../testing/rows.ts";
import { type Worker, withWorker } from "../testing/worker.ts";

const [ALICE, BOB] = [accountIdOf("Alice"), accountIdOf("Bob")];
const DETECTED_AT = "2026-01-15T12:00:00.000Z";
const SEEN = { accountId: ALICE, detectedAt: DETECTED_AT };
const KEY = `item-discrepancy:${ALICE}`;

/** What they never got, and a pet of which they have two and not three. */
const [WRONG_10, WRONG_20, ONLY_A_COUNT] = [
  { itemId: 10, realQuantity: 0, storedQuantity: 1 },
  { itemId: 20, realQuantity: 0, storedQuantity: 5 },
  { itemId: 30, realQuantity: 2, storedQuantity: 3 },
];

const discrepancyOf = (username: string, detectedAt = DETECTED_AT) => ({
  accountId: accountIdOf(username),
  username,
  items: [WRONG_10, WRONG_20, ONLY_A_COUNT],
  detectedAt,
  inputItemCount: 2,
  storedItemCount: 3,
});

const insertObtained = (
  n: number,
  type: "new_item_obtained" | "pet_obtained",
  data: object,
  createdAt: string,
  accountId = ALICE,
) => insert("activities", { id: uuid(n), accountId, type, data, createdAt });

const setUp = Effect.fnUntraced(function* ({
  kv,
}: Worker["Service"]["outside"]) {
  for (const username of ["Alice", "Bob"]) {
    yield* insertAccount(username);
    yield* insertItems(username, { 10: 1, 20: 5, 30: 3 });
  }
  const got = "new_item_obtained";
  yield* insertObtained(1, got, { itemId: 10 }, "2026-01-01 00:00:00");
  yield* insertObtained(2, got, { itemId: 10 }, "2026-01-20 00:00:00");
  yield* insertObtained(3, got, { itemId: 20 }, "2026-01-01 00:00:00");
  yield* insertObtained(4, got, { itemId: 30 }, "2026-01-01 00:00:00");
  const pet = "pet_obtained";
  yield* insertObtained(5, pet, { itemId: 30 }, "2026-01-01 00:00:00");
  yield* insertObtained(
    6,
    pet,
    { itemId: 30, count: 3 },
    "2026-01-15 11:59:59",
  );
  yield* insertObtained(
    7,
    pet,
    { itemId: 30, count: 3 },
    "2026-01-15 12:00:01",
  );
  yield* insertObtained(8, got, { itemId: 10 }, "2026-01-01 00:00:00", BOB);
  kv.set(KEY, JSON.stringify(discrepancyOf("Alice")));
  kv.set(`diff:${ALICE}`, "old");
});

describe("the discrepancies", () => {
  it.live("are listed newest first, without the ones that can't be read", () =>
    withWorker(({ client, outside: { kv } }) =>
      Effect.gen(function* () {
        const save = (value: ReturnType<typeof discrepancyOf>) =>
          kv.set(`item-discrepancy:${value.accountId}`, JSON.stringify(value));
        save(discrepancyOf("Alice"));
        save(discrepancyOf("Bob", "2026-01-16T12:00:00.000Z"));
        kv.set("item-discrepancy:broken", "{}").set("another", "{}");
        yield* insertAccount("Alice");
        yield* insertAccount("Bob");
        const got = "new_item_obtained";
        // By then, our old bug was gone. Bob's is from when it wasn't.
        yield* insertObtained(1, got, { itemId: 10 }, "2025-10-20 00:00:00");
        yield* insertObtained(2, got, { itemId: 10 }, "2025-12-01 00:00:00");
        yield* insertObtained(
          3,
          got,
          { itemId: 10 },
          "2025-10-20 00:00:00",
          BOB,
        );
        assert.deepStrictEqual(yield* client.discrepancies.list(), [
          {
            accountId: BOB,
            username: "Bob",
            detectedAt: "2026-01-16T12:00:00.000Z",
            itemCount: 2,
            otherItemIds: [],
          },
          { ...SEEN, username: "Alice", itemCount: 2, otherItemIds: [10] },
        ]);
      }),
    ),
  );

  it.live("are only about items that aren't in the log", () =>
    withWorker(({ client, outside: { kv } }) =>
      Effect.gen(function* () {
        for (let i = 0; i < 150; i++) {
          kv.set(
            `item-discrepancy:${i}`,
            JSON.stringify({ ...discrepancyOf("Bob"), items: [ONLY_A_COUNT] }),
          );
        }
        assert.deepStrictEqual(yield* client.discrepancies.list(), []);
        kv.set(KEY, JSON.stringify(discrepancyOf("Alice")));
        const listed = yield* client.discrepancies.list();
        assert.deepStrictEqual(
          listed.map(({ username }) => username),
          ["Alice"],
        );
      }),
    ),
  );

  it.live("say when we announced what they don't have", () =>
    withWorker(({ client, outside }) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* setUp(outside);
        const found = yield* client.discrepancies.find({
          payload: { accountId: ALICE },
        });
        assert.deepStrictEqual(
          found?.items.map((item) => `${item.itemId}: ${item.announcedAt}`),
          ["10: 2026-01-20 00:00:00", "20: 2026-01-01 00:00:00"],
        );
        assert.strictEqual(found?.falseActivities, 3);
        assert.isTrue(found?.hasAccount);
        yield* sql`delete from accounts where id = ${ALICE}`;
        const gone = yield* client.discrepancies.find({
          payload: { accountId: ALICE },
        });
        assert.isFalse(gone?.hasAccount);
        const none = yield* client.discrepancies.find({
          payload: { accountId: BOB },
        });
        assert.isNull(none);
      }),
    ),
  );
});

describe("reconciling", () => {
  it.live("takes away what isn't in their log, and no counts", () =>
    withWorker(({ client, outside }) =>
      Effect.gen(function* () {
        yield* setUp(outside);
        const { changes, result } = yield* changesOf(
          client.discrepancies.reconcile({ payload: SEEN }),
        );
        assert.deepStrictEqual(result, {
          itemsRemoved: 2,
          activitiesRemoved: 3,
        });
        const { accounts, activities, player_items, ...others } = changes;
        assert.deepStrictEqual(others, {});
        assert.deepStrictEqual(player_items?.came, [
          {
            account_id: ALICE,
            ids: [30],
            quantities: [3],
            logged_at: ["2026-01-26T12:00:00"],
          },
        ]);
        assert.deepStrictEqual(accounts?.came, [
          { ...accounts?.went[0], force_resync_items: true },
        ]);
        assert.deepStrictEqual(activities?.came, []);
        assert.sameMembers(activities?.went.map(({ id }) => id) ?? [], [
          uuid(1),
          uuid(2),
          uuid(3),
        ]);
        assert.deepStrictEqual([...outside.kv.keys()], []);
      }),
    ),
  );

  it.live("happens once for two at the same time", () =>
    withWorker(({ client, outside }) =>
      Effect.gen(function* () {
        yield* setUp(outside);
        const reconcile = client.discrepancies.reconcile({ payload: SEEN });
        yield* reconcile;
        const { changes, result } = yield* changesOf(Effect.flip(reconcile));
        assert.include(result.message, "Nothing was done.");
        assert.deepStrictEqual(changes, {});
      }),
    ),
  );

  it.live("does nothing when they synced since the page was open", () =>
    withWorker(({ client, outside }) =>
      Effect.gen(function* () {
        yield* setUp(outside);
        const newer = JSON.stringify(
          discrepancyOf("Alice", "2026-01-16T00:00:00.000Z"),
        );
        outside.kv.set(KEY, newer);
        const { changes } = yield* changesOf(
          Effect.all([
            Effect.flip(client.discrepancies.reconcile({ payload: SEEN })),
            Effect.flip(client.discrepancies.dismiss({ payload: SEEN })),
            Effect.flip(
              client.discrepancies.removeItems({
                payload: { ...SEEN, itemIds: [10] },
              }),
            ),
          ]),
        );
        assert.deepStrictEqual(changes, {});
        assert.strictEqual(outside.kv.get(KEY), newer);
      }),
    ),
  );
});

it.live("removing one item keeps the rest of the discrepancy", () =>
  withWorker(({ client, outside }) =>
    Effect.gen(function* () {
      yield* setUp(outside);
      const { changes, result } = yield* changesOf(
        client.discrepancies.removeItems({
          payload: { ...SEEN, itemIds: [20, 30] },
        }),
      );
      // Item 30 is in their log.
      assert.deepStrictEqual(result, {
        itemsRemoved: 1,
        activitiesRemoved: 1,
      });
      assert.deepStrictEqual(
        changes["player_items"]?.came[0]?.["ids"],
        [10, 30],
      );
      assert.deepStrictEqual(
        changes["activities"]?.went.map(({ id }) => id),
        [uuid(3)],
      );
      assert.deepStrictEqual(JSON.parse(outside.kv.get(KEY) ?? ""), {
        ...discrepancyOf("Alice"),
        items: [WRONG_10],
      });
      yield* client.discrepancies.removeItems({
        payload: { ...SEEN, itemIds: [10] },
      });
      assert.isFalse(outside.kv.has(KEY));
    }),
  ),
);

it.live("dismissing changes nothing but the discrepancy", () =>
  withWorker(({ client, outside }) =>
    Effect.gen(function* () {
      yield* setUp(outside);
      const { changes } = yield* changesOf(
        client.discrepancies.dismiss({ payload: SEEN }),
      );
      assert.deepStrictEqual(changes, {});
      assert.deepStrictEqual([...outside.kv.keys()], [`diff:${ALICE}`]);
    }),
  ),
);
