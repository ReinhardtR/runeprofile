import { PGlite } from "@electric-sql/pglite";
import { drizzle as pgliteDrizzle } from "drizzle-orm/pglite";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { beforeAll, beforeEach, expect, test } from "vitest";

import * as schema from "@runeprofile/db";
import { Database } from "@runeprofile/db";

import {
  finishLastDay,
  getKnownTotals,
  recordHistory,
} from "~/lib/history/player-history";

const MIGRATIONS = path.resolve(
  import.meta.dirname,
  "../../../../../packages/db/drizzle",
);
const client = new PGlite();
const db = pgliteDrizzle(client, {
  schema,
  casing: "snake_case",
}) as unknown as Database;

beforeAll(async () => {
  for (const file of readdirSync(MIGRATIONS).sort()) {
    if (!file.endsWith(".sql")) continue;
    await client.exec(readFileSync(path.join(MIGRATIONS, file), "utf8"));
  }
}, 30_000);

const ME = "a".repeat(28);
beforeEach(() =>
  client.exec(`
    TRUNCATE accounts CASCADE;
    INSERT INTO accounts (id, username, account_type) VALUES ('${ME}', 'Me', 0);
  `),
);

const [ATTACK, MINING, ZULRAH] = [1, 3, 173];

const record = (day: string, totals: Record<number, number>) =>
  recordHistory(db, ME, {
    day,
    totals: new Map(
      Object.entries(totals).map(([metric, total]) => [Number(metric), total]),
    ),
  });

const getRows = () =>
  db
    .select()
    .from(schema.playerHistory)
    .orderBy(schema.playerHistory.month)
    .then((rows) => rows.map(({ accountId: _, ...row }) => row));

test("keeps only what changed on each day", async () => {
  await record("2026-12-03", { [ATTACK]: 100, [MINING]: 50 });
  await record("2026-12-05", { [ATTACK]: 180, [MINING]: 50 });
  await record("2026-12-06", { [ATTACK]: 180, [MINING]: 50, [ZULRAH]: 1 });

  expect(await getRows()).toEqual([
    {
      month: "2026-12-01",
      days: [3, 3, 5, 6],
      metrics: [ATTACK, MINING, ATTACK, ZULRAH],
      totals: [100, 50, 180, 1],
    },
  ]);
});

test("begins a month with everything known before it", async () => {
  await record("2026-10-30", { [ATTACK]: 100, [MINING]: 50 });
  await record("2026-10-31", { [ATTACK]: 120, [MINING]: 50 });
  // Nobody synced in November.
  await record("2026-12-02", { [ATTACK]: 150, [MINING]: 50 });

  const rows = await getRows();
  expect(rows[1]).toEqual({
    month: "2026-12-01",
    days: [0, 0, 2],
    metrics: [ATTACK, MINING, ATTACK],
    totals: [120, 50, 150],
  });
  expect(getKnownTotals(rows[1]!)).toEqual(
    new Map([
      [ATTACK, 150],
      [MINING, 50],
    ]),
  );
});

test("a day without changes adds nothing, not even a new month", async () => {
  await record("2026-11-30", { [ATTACK]: 100 });
  await record("2026-12-01", { [ATTACK]: 100 });
  await record("2026-12-01", {});
  expect(await getRows()).toHaveLength(1);
});

test("the same day twice, or an older one, changes nothing", async () => {
  await record("2026-11-20", { [ATTACK]: 90 });
  await record("2026-12-05", { [ATTACK]: 100 });
  const rows = await getRows();

  await record("2026-12-05", { [ATTACK]: 130 });
  await record("2026-12-04", { [ATTACK]: 70 });
  await record("2026-10-25", { [ATTACK]: 70 });
  expect(await getRows()).toEqual(rows);
});

test("a sync that was overtaken doesn't add today's numbers", async () => {
  await client.exec(`
    INSERT INTO skills (account_id, name, xp) VALUES ('${ME}', 'Attack', 100);
    UPDATE accounts SET totals_day = '2026-12-06';
  `);
  await finishLastDay(db, ME, "2026-12-05", "2026-12-06");
  expect(await getRows()).toEqual([]);

  await finishLastDay(db, ME, "2026-12-06", "2026-12-07");
  expect(await getRows()).toMatchObject([{ days: [6], totals: [100] }]);
});

test("goes away with the profile", async () => {
  await record("2026-12-05", { [ATTACK]: 100 });
  await client.exec(`DELETE FROM accounts WHERE id = '${ME}'`);
  expect(await getRows()).toEqual([]);
});
