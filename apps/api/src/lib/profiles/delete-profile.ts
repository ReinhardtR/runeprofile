import { eq } from "drizzle-orm";

import {
  Database,
  accounts,
  achievementDiaryTiers,
  activities,
  bossRecords,
  combatAchievementTiers,
  combatAchievementVarps,
  items,
  playerDiaries,
  playerItems,
  playerQuests,
  playerSkills,
  quests,
  skills,
} from "@runeprofile/db";

import { deleteClanImages } from "~/lib/clan/clan-images";
import { RuneProfileAccountNotFoundError } from "~/lib/errors";
import { deletePlayerModels } from "~/lib/models/manage-models";

export async function deleteProfile(
  db: Database,
  bucket: R2Bucket,
  id: string,
) {
  const account = await db.query.accounts.findFirst({
    where: eq(accounts.id, id),
    columns: {
      username: true,
    },
    with: { clanPage: { columns: { logo: true, banner: true } } },
  });

  if (!account) {
    throw RuneProfileAccountNotFoundError;
  }

  // delete references to the account
  await Promise.all([
    db
      .delete(achievementDiaryTiers)
      .where(eq(achievementDiaryTiers.accountId, id)),
    db.delete(playerDiaries).where(eq(playerDiaries.accountId, id)),
    db
      .delete(combatAchievementTiers)
      .where(eq(combatAchievementTiers.accountId, id)),
    db
      .delete(combatAchievementVarps)
      .where(eq(combatAchievementVarps.accountId, id)),
    db.delete(bossRecords).where(eq(bossRecords.accountId, id)),
    db.delete(items).where(eq(items.accountId, id)),
    db.delete(playerItems).where(eq(playerItems.accountId, id)),
    db.delete(quests).where(eq(quests.accountId, id)),
    db.delete(playerQuests).where(eq(playerQuests.accountId, id)),
    db.delete(skills).where(eq(skills.accountId, id)),
    db.delete(playerSkills).where(eq(playerSkills.accountId, id)),
    db.delete(activities).where(eq(activities.accountId, id)),
  ]);

  await db.delete(accounts).where(eq(accounts.id, id));

  // Delete player models from R2 bucket
  try {
    await deletePlayerModels(bucket, account.username);
  } catch (error) {
    console.error("Failed to delete player models:", error);
  }
  if (account.clanPage) {
    await deleteClanImages(bucket, Object.values(account.clanPage));
  }

  return { username: account.username };
}
