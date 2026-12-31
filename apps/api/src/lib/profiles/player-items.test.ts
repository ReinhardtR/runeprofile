import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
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

const { playerItems } = schema;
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

test("a player without a row has an empty log, until the first item", async () => {
  // A sync without items has no reason to make one.
  await sync([]);
  expect(await stored()).toEqual([]);
  expect(await getItemQuantities(db, ID)).toEqual([]);
  expect((await getProfileById(db, ID)).items).toEqual([]);

  const { appliedItemDeltas } = await sync([{ id: 7, quantity: 1 }], {
    deltas: [{ id: 5, delta: 1, cap: 250 }],
  });
  expect(appliedItemDeltas).toEqual([]);
  expect(await quantities()).toEqual([[7, 1]]);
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

test("every read has the items, with their dates", async () => {
  const [snakeling, onyx, bow] = [12921, 12922, 20997];
  const day = "2025-01-02 00:00:00";
  await db.insert(playerItems).values([
    {
      accountId: ID,
      ids: [snakeling, onyx, bow],
      quantities: [2, 0, 1],
      loggedAt: [day, "2025-01-02 03:04:05.6", day],
    },
    { accountId: OTHER, ids: [onyx], quantities: [7], loggedAt: [day] },
  ]);
  await db.update(schema.accounts).set({ groupName: "Duo" });
  const kv = { get: async () => null, put: async () => {} };

  expect(await getItemQuantities(db, ID)).toEqual([
    { id: snakeling, quantity: 2 },
    { id: onyx, quantity: 0 },
    { id: bow, quantity: 1 },
  ]);
  const profile = await getProfileById(db, ID);
  expect(profile.items.map((item) => item.createdAt)[1]).toBe(
    "2025-01-02T03:04:05.6",
  );
  const { members } = await getGroup(db, "duo");
  expect(members.map((member) => member.items.length)).toEqual([3, 1]);
  const page = await getCollectionLogPage(db, "alice", "zulrah");
  expect(page.items.find(({ id }) => id === snakeling)?.quantity).toBe(2);
  // What new items are judged against.
  const updates = await getProfileUpdates(db, kv as unknown as KVNamespace, {
    id: ID,
    username: "alice",
    accountType: 0,
    achievementDiaryTiers: [],
    items: { [snakeling]: 3, [bow]: 1, [onyx]: 1 },
    quests: {},
    skills: {},
  });
  expect(updates.items).toEqual([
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

test("ends up right after any mix of writes", async () => {
  const int = (max: number) => Math.floor(Math.random() * max);
  const expected = new Map<number, number>();
  const check = async () =>
    expect(await quantities()).toEqual([...expected].sort(([a], [b]) => a - b));

  for (let i = 0; i < 600; i++) {
    const ids = [...new Set(Array.from({ length: 1 + int(6) }, () => int(60)))];
    const half = Math.ceil(ids.length / 2);
    const [some, rest] = [ids.slice(0, half), ids.slice(half)];
    const changed = some.map((id) => ({ id, quantity: 1 + int(300) }));
    const kind = Math.random();
    if (kind < 0.2) {
      await correct(rest, changed);
      for (const { id, quantity } of changed) {
        if (expected.has(id)) expected.set(id, quantity);
      }
      rest.forEach((id) => expected.delete(id));
    } else if (kind < 0.3) {
      const removed = rest.map((id) => ({ id, quantity: 0 }));
      await sync([...changed, ...removed], { mayLower: true });
      changed.forEach(({ id, quantity }) => expected.set(id, quantity));
      rest.forEach((id) => expected.delete(id));
    } else {
      const mayLower = kind < 0.4;
      const deltas = rest.map((id) => ({
        id,
        delta: 1 + int(3),
        cap: Math.random() < 0.5 ? 250 : 65535,
      }));
      await sync(changed, { mayLower, deltas });
      for (const { id, quantity } of changed) {
        const had = mayLower ? 0 : (expected.get(id) ?? 0);
        expected.set(id, Math.max(had, quantity));
      }
      for (const { id, delta, cap } of deltas) {
        const had = expected.get(id);
        if (had) expected.set(id, Math.min(had + delta, Math.max(had, cap)));
      }
    }
    if (i % 50 === 0) await check();
  }
  await check();
  expect(expected.size).toBeGreaterThan(20);
}, 120_000);
