import { sql } from "drizzle-orm";

import { type Database } from "./drizzle";

const OLD_TABLES = ["achievement_diary_tiers", "items", "quests", "skills"];
const UNDEFINED_TABLE = "42P01";

/**
 * Nothing uses these tables anymore, but an account can't be deleted while they
 * have rows of it. Also works once they are dropped.
 */
export async function deleteFromOldTables(db: Database, accountId: string) {
  for (const table of OLD_TABLES) {
    try {
      await db.execute(
        sql`delete from ${sql.identifier(table)} where account_id = ${accountId}`,
      );
    } catch (error) {
      const { cause = error } = error as { cause?: unknown };
      if ((cause as { code?: string }).code !== UNDEFINED_TABLE) throw error;
    }
  }
}
