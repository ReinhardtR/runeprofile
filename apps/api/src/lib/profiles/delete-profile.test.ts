import { PGlite } from "@electric-sql/pglite";
import { drizzle as pgliteDrizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { expect, test } from "vitest";

import * as schema from "@runeprofile/db";
import { Database } from "@runeprofile/db";

import { deleteProfile } from "~/lib/profiles/delete-profile";

const ID = "a".repeat(28);
const bucket = { delete: async () => {} } as unknown as R2Bucket;

test("deletes a profile with rows in the old tables, and without those tables", async () => {
  const client = new PGlite();
  const pglite = pgliteDrizzle(client, { schema, casing: "snake_case" });
  const db = pglite as unknown as Database;
  await migrate(pglite, { migrationsFolder: "../../packages/db/drizzle" });
  const add = () =>
    db
      .insert(schema.accounts)
      .values({ id: ID, username: "Example", accountType: 0 });

  await add();
  await client.exec(`
    INSERT INTO items (account_id, id, quantity) VALUES ('${ID}', 1, 1);
    INSERT INTO quests VALUES ('${ID}', 1, 2);
    INSERT INTO skills VALUES ('${ID}', 'Attack', 1);
    INSERT INTO achievement_diary_tiers VALUES ('${ID}', 1, 1, 1);
  `);
  await deleteProfile(db, bucket, ID);
  expect(await db.select().from(schema.accounts)).toEqual([]);

  await add();
  await client.exec(
    "DROP TABLE items, quests, skills, achievement_diary_tiers",
  );
  await deleteProfile(db, bucket, ID);
  expect(await db.select().from(schema.accounts)).toEqual([]);
}, 60_000);
