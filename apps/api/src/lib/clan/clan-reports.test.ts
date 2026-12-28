import { PGlite } from "@electric-sql/pglite";
import { drizzle as pgliteDrizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, beforeEach, expect, test } from "vitest";

import * as schema from "@runeprofile/db";
import { Database } from "@runeprofile/db";

import { recordClanReport } from "~/lib/clan/clan-reports";

const pglite = pgliteDrizzle(new PGlite(), { schema, casing: "snake_case" });
const db = pglite as unknown as Database;

const ID = "a".repeat(28);
const OTHER = "b".repeat(28);
const CLAN = { name: "The Pax", joinedOn: "2024-03-09", owner: "Alice" };

beforeAll(async () => {
  await migrate(pglite, { migrationsFolder: "../../packages/db/drizzle" });
  await db
    .insert(schema.accounts)
    .values({ id: ID, username: "bob", accountType: 0 });
}, 60_000);

beforeEach(async () => {
  await db.delete(schema.clanReports);
});

const reports = () =>
  db.query.clanReports.findMany({
    orderBy: (table, { asc }) => asc(table.clanName),
  });

const setReportedAt = (reportedAt: string) =>
  db.update(schema.clanReports).set({ reportedAt });

test("a renamed clan leaves two names with the same join date", async () => {
  await recordClanReport(db, ID, CLAN);
  await recordClanReport(db, ID, { ...CLAN, name: "The Pox" });

  expect(await reports()).toMatchObject([
    { clanName: "The Pax", joinedOn: "2024-03-09", ownerName: "Alice" },
    { clanName: "The Pox", joinedOn: "2024-03-09", ownerName: "Alice" },
  ]);
});

test("the same report is written at most once a day", async () => {
  await recordClanReport(db, ID, CLAN);
  const recent = new Date(Date.now() - 3_600_000).toISOString().slice(0, 19);
  await setReportedAt(recent);
  await recordClanReport(db, ID, CLAN);
  expect((await reports())[0]!.reportedAt.replace(" ", "T")).toBe(recent);

  await setReportedAt("2026-01-01 00:00:00");
  await recordClanReport(db, ID, CLAN);
  expect((await reports())[0]!.reportedAt > "2026-01-02").toBe(true);
});

test("a new owner or join date is stored right away", async () => {
  await recordClanReport(db, ID, CLAN);
  await recordClanReport(db, ID, {
    name: "The Pax",
    joinedOn: "2025-01-01",
    owner: "Carol",
  });

  expect(await reports()).toMatchObject([
    { joinedOn: "2025-01-01", ownerName: "Carol" },
  ]);
});

test("a report with a detail missing keeps what we knew", async () => {
  await recordClanReport(db, ID, CLAN);
  await recordClanReport(db, ID, { name: "The Pax", joinedOn: CLAN.joinedOn });
  await recordClanReport(db, ID, { name: "The Pax", owner: CLAN.owner });

  expect(await reports()).toMatchObject([
    { joinedOn: "2024-03-09", ownerName: "Alice" },
  ]);
});

test("older plugins report nothing to store", async () => {
  await recordClanReport(db, ID, { name: "The Pax" });

  expect(await reports()).toEqual([]);
});

test("reports are forgotten once the player shares no clan", async () => {
  await db
    .insert(schema.accounts)
    .values({ id: OTHER, username: "carol", accountType: 0 });
  await recordClanReport(db, ID, CLAN);
  await recordClanReport(db, OTHER, CLAN);
  await recordClanReport(db, ID, { name: "" });

  expect(await reports()).toMatchObject([{ accountId: OTHER }]);
});
