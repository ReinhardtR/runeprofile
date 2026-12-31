import { InferInsertModel, eq } from "drizzle-orm";

import {
  Database,
  accounts,
  activities,
  clanActivities,
  withValues,
} from "@runeprofile/db";
import { ActivityEvent } from "@runeprofile/runescape";

/** Gives the ids of those it added: an id that is already there is left alone. */
export async function addActivities(
  db: Pick<Database, "transaction">,
  input: {
    accountId: string;
    activities: Array<ActivityEvent>;
    /** One for each activity, new ones when left out. */
    ids?: Array<string>;
  },
): Promise<string[]> {
  const activitiesValues: Array<InferInsertModel<typeof activities>> =
    input.activities.map((activity, i) => ({
      id: input.ids?.[i] ?? crypto.randomUUID(),
      accountId: input.accountId,
      type: activity.type,
      data: activity.data,
    }));

  return await db.transaction(async (tx) => {
    if (activitiesValues.length === 0) return [];
    const added = await tx
      .insert(activities)
      .values(activitiesValues)
      .onConflictDoNothing()
      .returning({ id: activities.id, type: activities.type });

    const [account] = await tx
      .select({ clanName: accounts.clanName })
      .from(accounts)
      .where(eq(accounts.id, input.accountId))
      .limit(1);

    const clanName = account?.clanName || null;
    const clanActivitiesValues: Array<InferInsertModel<typeof clanActivities>> =
      clanName
        ? added.map((activity) => ({
            activityId: activity.id,
            clanName: clanName.toLowerCase(),
            activityType: activity.type,
          }))
        : [];

    await withValues(clanActivitiesValues, (v) =>
      tx.insert(clanActivities).values(v),
    );
    return added.map(({ id }) => id);
  });
}
