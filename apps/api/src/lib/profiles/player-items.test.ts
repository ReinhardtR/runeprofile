import { PGlite } from "@electric-sql/pglite";
import { and, eq, inArray } from "drizzle-orm";
import { drizzle as pgliteDrizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, beforeEach, expect, test } from "vitest";

import * as schema from "@runeprofile/db";
import {
  Database,
  removePlayerItems,
  setPlayerItemQuantities,
  startSavingItems,
} from "@runeprofile/db";

import { getCollectionLogPage } from "~/lib/collection-log/get-collection-log-page";
import { getGroup } from "~/lib/profiles/get-group";
import { getProfileById } from "~/lib/profiles/get-profile";
import {
  ProfileUpdates,
  getProfileUpdates,
} from "~/lib/profiles/get-profile-updates";
import { getItemQuantities } from "~/lib/profiles/player-items";
import { updateProfile } from "~/lib/profiles/update-profile";

const client = new PGlite();
const pglite = pgliteDrizzle(client, { schema, casing: "snake_case" });
const db = pglite as unknown as Database;

const { items, playerItems } = schema;
const ID = "a".repeat(28);
const OTHER = "b".repeat(28);

beforeAll(async () => {
  await migrate(pglite, { migrationsFolder: "../../packages/db/drizzle" });
  await db.insert(schema.accounts).values([
    { id: ID, username: "alice", accountType: 0 },
    { id: OTHER, username: "bob", accountType: 0 },
  ]);
}, 60_000);

beforeEach(async () => {
  await db.delete(playerItems);
  await db.delete(items);
});

type Item = { id: number; quantity: number };
type Delta = ProfileUpdates["itemDeltas"][number];

/** A quantity of 0 removes the item, like in a force resync. */
const sync = (
  changed: Item[],
  { mayLower = false, deltas = [] as Delta[], id = ID } = {},
) =>
  updateProfile(
    db,
    {} as R2Bucket,
    {
      id,
      username: id === ID ? "alice" : "bob",
      pendingUsername: null,
      reportedName: "",
      lastReportedName: null,
      totalsDay: null,
      today: "2026-12-28",
      accountType: 0,
      currentProfile: { username: id === ID ? "alice" : "bob" },
      forceResync: false,
      itemsForceResynced: false,
      itemsMayLower: mayLower,
      storedGimGroupSize: null,
      achievementDiaryTiers: [],
      combatAchievementTiers: [],
      combatAchievementVarps: { newVarps: null, oldVarps: null },
      items: changed.map((item) => ({ ...item, oldQuantity: 0 })),
      itemDeltas: deltas,
      quests: [],
      skills: [],
    } as unknown as ProfileUpdates,
    [],
  );

/** What the admin app does, see `changeItems` there. */
const correct = (remove: number[], quantities: Item[]) =>
  db.transaction(async (tx) => {
    await startSavingItems(tx, ID);
    await tx
      .delete(items)
      .where(and(eq(items.accountId, ID), inArray(items.id, remove)));
    for (const { id, quantity } of quantities) {
      await tx
        .update(items)
        .set({ quantity })
        .where(and(eq(items.accountId, ID), eq(items.id, id)));
    }
    await removePlayerItems(tx, ID, remove);
    await setPlayerItemQuantities(tx, ID, quantities);
  });

const read = async (query: string) =>
  (
    await client.query<Item & { account_id: string; at: string }>(
      `select account_id, id, quantity, at::text from (${query}) x order by 1, 2`,
    )
  ).rows;
const stored = () =>
  read(
    `select account_id, s.* from player_items, unnest(ids, quantities, logged_at) s(id, quantity, at)`,
  );
const storedOld = () =>
  read("select account_id, id, quantity, created_at as at from items");
const quantities = async () =>
  (await stored()).map(({ id, quantity }) => [id, quantity]);

test("keeps the date an item was logged, and only lowers when told to", async () => {
  await sync([
    { id: 9, quantity: 1 },
    { id: 5, quantity: 3 },
  ]);
  const [five] = await stored();
  await sync([
    { id: 5, quantity: 2 },
    { id: 7, quantity: 1 },
  ]);
  expect(await quantities()).toEqual([
    [5, 3],
    [7, 1],
    [9, 1],
  ]);
  await sync([{ id: 5, quantity: 2 }], { mayLower: true });
  expect((await stored())[0]).toEqual({ ...five, quantity: 2 });
});

test("the first sync of a player who isn't copied yet copies the whole log", async () => {
  await db.insert(items).values([
    { accountId: ID, id: 5, quantity: 3, createdAt: "2025-01-02 03:04:05.678" },
    { accountId: ID, id: 6, quantity: 1 },
    { accountId: OTHER, id: 8, quantity: 1 },
  ]);
  // A sync without items has no reason to.
  await sync([]);
  expect(await stored()).toEqual([]);

  const { appliedItemDeltas } = await sync([{ id: 7, quantity: 1 }], {
    deltas: [{ id: 5, delta: 1, cap: 250 }],
  });
  expect(appliedItemDeltas).toEqual([{ id: 5, quantity: 4 }]);
  expect(await quantities()).toEqual([
    [5, 4],
    [6, 1],
    [7, 1],
  ]);
  expect((await stored())[0]!.at).toBe("2025-01-02 03:04:05.678");
});

test("an increase stops at the cap, and never adds or lowers", async () => {
  await sync([
    { id: 5, quantity: 249 },
    { id: 6, quantity: 400 },
  ]);
  await sync([], {
    deltas: [5, 6, 8].map((id) => ({ id, delta: 7, cap: 250 })),
  });
  expect(await quantities()).toEqual([
    [5, 250],
    [6, 400],
  ]);
});

test("an admin can remove and correct, but not add", async () => {
  await sync([
    { id: 5, quantity: 3 },
    { id: 6, quantity: 3 },
  ]);
  await correct(
    [6, 7],
    [
      { id: 5, quantity: 1 },
      { id: 8, quantity: 1 },
    ],
  );
  expect(await quantities()).toEqual([[5, 1]]);
});

test("every read is the same with and without a row", async () => {
  const [snakeling, onyx, bow] = [12921, 12922, 20997];
  await db.insert(items).values([
    { accountId: ID, id: bow, quantity: 1 },
    { accountId: ID, id: snakeling, quantity: 2 },
    {
      accountId: ID,
      id: onyx,
      quantity: 0,
      createdAt: "2025-01-02 03:04:05.6",
    },
    { accountId: OTHER, id: onyx, quantity: 7 },
  ]);
  await db.update(schema.accounts).set({ groupName: "Duo" });
  const kv = { get: async () => null, put: async () => {} };
  const read = async () => ({
    profile: await getProfileById(db, ID),
    group: await getGroup(db, "duo"),
    page: await getCollectionLogPage(db, "alice", "zulrah"),
    quantities: await getItemQuantities(db, ID),
    // What new items are judged against.
    updates: await getProfileUpdates(db, kv as unknown as KVNamespace, {
      id: ID,
      username: "alice",
      accountType: 0,
      achievementDiaryTiers: [],
      items: { [snakeling]: 3, [bow]: 1, [onyx]: 1 },
      quests: {},
      skills: {},
    }),
  });

  const without = await read();
  expect(await stored()).toEqual([]);
  for (const id of [ID, OTHER]) {
    await db.transaction((tx) => startSavingItems(tx, id));
  }
  expect((await stored()).length).toBe(4);
  expect(await read()).toEqual(without);

  expect(without.quantities).toEqual([
    { id: snakeling, quantity: 2 },
    { id: onyx, quantity: 0 },
    { id: bow, quantity: 1 },
  ]);
  expect(without.profile.items.map((item) => item.createdAt)[1]).toBe(
    "2025-01-02T03:04:05.6",
  );
  expect(without.group.members.map((member) => member.items.length)).toEqual([
    3, 1,
  ]);
  expect(without.updates.items).toEqual([
    { id: snakeling, quantity: 3, oldQuantity: 2 },
    { id: onyx, quantity: 1, oldQuantity: 0 },
  ]);
});

test("goes away with the account", async () => {
  const id = "c".repeat(28);
  await db
    .insert(schema.accounts)
    .values({ id, username: "carol", accountType: 0 });
  await db
    .insert(playerItems)
    .values({ accountId: id, ids: [], quantities: [], loggedAt: [] });
  await db.delete(schema.accounts).where(eq(schema.accounts.id, id));
  expect(await db.select().from(playerItems)).toEqual([]);
});

test("ends up like the old table after any mix of writes", async () => {
  const int = (max: number) => Math.floor(Math.random() * max);
  const both = async () => expect(await stored()).toEqual(await storedOld());
  await db.insert(items).values(
    // Some at 0, which nothing writes anymore but old rows could have.
    Array.from({ length: 30 }, (_, i) => ({
      accountId: ID,
      id: i * 2,
      quantity: i % 5,
    })),
  );

  for (let i = 0; i < 600; i++) {
    const ids = [...new Set(Array.from({ length: 1 + int(6) }, () => int(60)))];
    const half = Math.ceil(ids.length / 2);
    const [some, rest] = [ids.slice(0, half), ids.slice(half)];
    const changed = some.map((id) => ({ id, quantity: 1 + int(300) }));
    const kind = Math.random();
    if (kind < 0.2) {
      await correct(rest, changed);
    } else if (kind < 0.3) {
      const removed = rest.map((id) => ({ id, quantity: 0 }));
      await sync([...changed, ...removed], { mayLower: true });
    } else {
      await sync(changed, {
        mayLower: kind < 0.4,
        deltas: rest.map((id) => ({
          id,
          delta: 1 + int(3),
          cap: Math.random() < 0.5 ? 250 : 65535,
        })),
      });
    }
    if (i % 50 === 0) await both();
  }
  await both();
  expect((await stored()).length).toBeGreaterThan(20);
}, 120_000);
