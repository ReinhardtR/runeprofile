import { InferInsertModel, and, eq, gt, inArray, sql } from "drizzle-orm";

import {
  Database,
  accounts,
  activities,
  clanActivities,
  combatAchievementTiers,
  combatAchievementVarps,
  increasePlayerItems,
  refusedProfiles,
  removePlayerItems,
  savePlayerItems,
  startSavingItems,
  withValues,
} from "@runeprofile/db";
import { buildConflictUpdateColumns } from "@runeprofile/db";
import { ActivityEvent } from "@runeprofile/runescape";

import { checkDuplicatePetEvents } from "~/lib/activity-log/check-activity-events";
import { assertNotBanned } from "~/lib/bans/bans";
import { assertNotRaised } from "~/lib/hiscores/store";
import { recordNameChange } from "~/lib/history/name-changes";
import { renamePlayerModels } from "~/lib/models/manage-models";
import { ProfileUpdates } from "~/lib/profiles/get-profile-updates";
import { savePlayerDiaries } from "~/lib/profiles/player-diaries";
import { savePlayerQuests } from "~/lib/profiles/player-quests";
import { savePlayerSkills } from "~/lib/profiles/player-skills";

export async function updateProfile(
  db: Database,
  bucket: R2Bucket,
  updates: ProfileUpdates,
  activityEvents: ActivityEvent[],
): Promise<{
  updatedAt: string;
  /** Resulting quantities of the items a delta was applied to. */
  appliedItemDeltas: Array<{ id: number; quantity: number }>;
  /** Everything recorded: the given events plus any duplicate pets. */
  activities: ActivityEvent[];
}> {
  const accountId = updates.id;

  const combatAchievementTiersValues = updates.combatAchievementTiers.map(
    (tier) => ({
      accountId,
      id: tier.id,
      completedCount: tier.completedCount,
    }),
  );

  // Zero-quantity updates are deletion signals from a force resync
  const changedItems = updates.items.filter((item) => item.quantity > 0);

  const deletedItemIds = updates.items
    .filter((item) => item.quantity === 0)
    .map((item) => item.id);

  let appliedItemDeltas: Array<{ id: number; quantity: number }> = [];

  // The plugin reports "no clan" as an empty-string clan name — normalize to
  // null so '' never reaches the database (empty-string clan names previously
  // accumulated in accounts and bloated the clan_activities indexes).
  const clanName = updates.clan?.name || null;

  let resultUpdatedAt: string | undefined;
  let recordedActivities = activityEvents;

  await db.transaction(async (tx) => {
    if (!updates.currentProfile) {
      await tx.insert(accounts).values({
        id: updates.id,
        username: updates.username,
        pendingUsername: updates.pendingUsername,
        accountType: updates.accountType,
      });
      // Here, so that being let in lasts until there is a profile.
      await tx
        .delete(refusedProfiles)
        .where(eq(refusedProfiles.accountId, accountId));
    }
    if (updates.lastReportedName !== null) {
      await recordNameChange(tx, accountId, {
        last: updates.lastReportedName,
        reported: updates.reportedName,
      });
    }
    if (updates.items.length > 0 || updates.itemDeltas.length > 0) {
      await startSavingItems(tx, accountId);
    }

    await Promise.all([
      tx
        .update(accounts)
        .set({
          username: updates.username,
          pendingUsername: updates.pendingUsername,
          reportedName: updates.reportedName,
          accountType: updates.accountType,
          ...(updates.clan !== undefined && {
            clanName,
            clanRank: clanName ? (updates.clan?.rank ?? null) : null,
            clanIcon: clanName ? (updates.clan?.icon ?? null) : null,
            clanTitle: clanName ? updates.clan?.title || null : null,
          }),
          groupName: updates.groupName ?? null,
          ...(updates.gimGroupSize !== undefined && {
            gimGroupSize: updates.gimGroupSize,
          }),
          ...(updates.forceResync && { forceResync: false }),
          ...(updates.itemsForceResynced && { forceResyncItems: false }),
          totalsDay: updates.today,
          updatedAt: sql`now()`,
        })
        .where(eq(accounts.id, accountId))
        .returning({ updatedAt: accounts.updatedAt })
        .then((rows) => {
          resultUpdatedAt = rows[0]?.updatedAt;
        }),
      // Again, behind the row lock of that update: they can be banned while
      // this sync runs.
      assertNotBanned(tx, accountId),
      // Same for a check on the hiscores.
      ...(updates.raisedFrom === null ? [assertNotRaised(tx, accountId)] : []),
      savePlayerDiaries(tx, accountId, updates.achievementDiaryTiers),
      withValues(combatAchievementTiersValues, (values) =>
        tx
          .insert(combatAchievementTiers)
          .values(values)
          .onConflictDoUpdate({
            target: [
              combatAchievementTiers.accountId,
              combatAchievementTiers.id,
            ],
            set: buildConflictUpdateColumns(combatAchievementTiers, [
              "completedCount",
            ]),
          }),
      ),
      // Upsert combat achievement varps if present (new plugin clients) and
      // changed — every sync sends them, so writing unconditionally rewrote
      // the row ~500k times a day for nothing.
      ...(updates.combatAchievementVarps.newVarps &&
      !varpsEqual(
        updates.combatAchievementVarps.newVarps,
        updates.combatAchievementVarps.oldVarps,
      )
        ? [
            tx
              .insert(combatAchievementVarps)
              .values({
                accountId,
                varps: updates.combatAchievementVarps.newVarps,
              })
              .onConflictDoUpdate({
                target: combatAchievementVarps.accountId,
                set: { varps: updates.combatAchievementVarps.newVarps },
              }),
          ]
        : []),
      savePlayerItems(tx, accountId, changedItems, {
        mayLower: updates.itemsMayLower,
      }),
      removePlayerItems(tx, accountId, deletedItemIds),
      increasePlayerItems(tx, accountId, updates.itemDeltas).then((rows) => {
        appliedItemDeltas = rows;
      }),
      savePlayerQuests(tx, accountId, updates.quests),
      savePlayerSkills(tx, accountId, updates.skills),
    ]);

    // A duplicate pet's count is only known once its increase is applied. A
    // force resync only silences diffs against stored data; this is a live drop.
    recordedActivities = [
      ...activityEvents,
      ...checkDuplicatePetEvents(appliedItemDeltas),
    ];

    const activitiesValues: Array<InferInsertModel<typeof activities>> =
      recordedActivities.map((activity) => ({
        id: crypto.randomUUID(),
        accountId,
        type: activity.type,
        data: activity.data,
      }));
    const clanActivitiesValues: Array<InferInsertModel<typeof clanActivities>> =
      clanName
        ? activitiesValues.map((activity) => ({
            activityId: activity.id,
            clanName: clanName.toLowerCase(),
            activityType: activity.type,
          }))
        : [];

    await withValues(activitiesValues, (values) =>
      tx.insert(activities).values(values),
    );
    await withValues(clanActivitiesValues, (values) =>
      tx.insert(clanActivities).values(values),
    );
  });

  // Rename player models if username changed
  if (
    updates.currentProfile &&
    updates.currentProfile.username !== updates.username
  ) {
    try {
      await renamePlayerModels(
        bucket,
        updates.currentProfile.username,
        updates.username,
      );
    } catch (error) {
      console.error("Failed to rename player models:", error);
    }
  }

  return {
    updatedAt: resultUpdatedAt ?? new Date().toISOString(),
    appliedItemDeltas,
    activities: recordedActivities,
  };
}

function varpsEqual(
  a: Record<string, number>,
  b: Record<string, number> | null,
): boolean {
  if (!b) return false;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every((key) => b[key] === a[key]);
}
