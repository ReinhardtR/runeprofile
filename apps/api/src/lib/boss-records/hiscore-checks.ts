import { Database } from "@runeprofile/db";
import {
  HISCORE_LEADERBOARDS,
  HiscoreData,
  KcMilestoneEvent,
  getBossKillCounts,
  getHiscoreBossKillCounts,
  getHiscoreLeaderboardForAccountType,
} from "@runeprofile/runescape";

import {
  getBossRecords,
  recordHiscoreKillCounts,
} from "~/lib/boss-records/boss-records";
import { fetchJson } from "~/lib/fetch-json";
import { SkillXp, compareWithHiscores } from "~/lib/profiles/name-ownership";

/**
 * Waits after each failed attempt; when they run out, the next sync tries
 * again. Kept short: a Worker gets 30 seconds after its response.
 */
const RETRY_DELAYS_MS = [2_000, 5_000];

/**
 * Logs the KC milestones the hiscores show, for a player who just synced
 * without kill counts, now or before. Slow, so never make a sync wait on it.
 */
export async function checkHiscoreKillCounts(
  db: Database,
  player: {
    id: string;
    username: string;
    accountType: number;
    skills: SkillXp;
    killCounts: Record<string, number> | undefined;
  },
): Promise<KcMilestoneEvent[]> {
  if (hasKillCounts(player.killCounts)) return [];
  const stored = await getBossRecords(db, player.id);
  if (hasKillCounts(stored?.killCounts)) return [];

  const leaderboard = getHiscoreLeaderboardForAccountType(player.accountType);
  const url = `${HISCORE_LEADERBOARDS[leaderboard].url}?player=${encodeURIComponent(player.username)}`;
  let hiscores = await fetchJson<HiscoreData>(url);
  for (const delay of RETRY_DELAYS_MS) {
    if (hiscores !== "unavailable") break;
    await new Promise((resolve) => setTimeout(resolve, delay));
    hiscores = await fetchJson<HiscoreData>(url);
  }
  if (hiscores === "unavailable" || !hiscores) return [];

  // Someone else may hold the name, or the hiscores are behind: they only
  // update on logout. A later sync gets another look.
  if (!compareWithHiscores(hiscores, player.skills, {})?.claimantMatches) {
    return [];
  }
  return recordHiscoreKillCounts(
    db,
    player.id,
    getHiscoreBossKillCounts(hiscores),
  );
}

const hasKillCounts = (killCounts: Record<string, number> | undefined) =>
  Object.keys(getBossKillCounts(killCounts ?? {})).length > 0;
