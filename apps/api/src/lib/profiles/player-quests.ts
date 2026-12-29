import { SQL, eq, sql } from "drizzle-orm";

import { Database, playerQuests } from "@runeprofile/db";
import { QuestState } from "@runeprofile/runescape";

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

/** The quests a player started or finished. The others aren't listed. */
export function listQuests(
  row: { started: number[]; finished: number[] } | null | undefined,
): { id: number; state: QuestState }[] {
  const withState = (state: QuestState) => (id: number) => ({ id, state });
  return [
    ...(row?.started ?? []).map(withState(QuestState.IN_PROGRESS)),
    ...(row?.finished ?? []).map(withState(QuestState.FINISHED)),
  ].sort((a, b) => a.id - b.id);
}

export async function getPlayerQuests(db: Database, accountId: string) {
  return listQuests(
    await db.query.playerQuests.findFirst({
      where: eq(playerQuests.accountId, accountId),
      columns: { started: true, finished: true },
    }),
  );
}

/**
 * Saves the quests whose state changed, and leaves the player's other quests as
 * they are. Merged by the database, so syncs at the same time keep each other's
 * quests.
 */
export async function savePlayerQuests(
  tx: Transaction,
  accountId: string,
  changed: { id: number; state: number }[],
) {
  if (changed.length === 0) return;

  const withState = (state: QuestState) =>
    changed.filter((quest) => quest.state === state).map((quest) => quest.id);
  const started = withState(QuestState.IN_PROGRESS);
  const finished = withState(QuestState.FINISHED);

  const changedIds = `{${changed.map((quest) => quest.id).join(",")}}`;
  const merge = (stored: SQL, added: SQL) =>
    sql`array(select id from unnest(${stored}) id where id <> all(${changedIds}::int[])) || ${added}`;

  await tx
    .insert(playerQuests)
    .values({ accountId, started, finished })
    .onConflictDoUpdate({
      target: playerQuests.accountId,
      set: {
        started: merge(sql`${playerQuests.started}`, sql`excluded.started`),
        finished: merge(sql`${playerQuests.finished}`, sql`excluded.finished`),
      },
    });
}
