import { Database } from "@runeprofile/db";
import {
  CLIENT_KILL_COUNT_KEYS,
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

// One quick retry, then a later sync tries again. A Worker gets 30 seconds
// after its response, and posting a milestone has to fit in there too.
const RETRY_DELAY_MS = 2_000;
// Players sync often; do not pile on while the hiscores are down.
const UNAVAILABLE_COOLDOWN_SECONDS = 300;
const UNRANKED_COOLDOWN_SECONDS = 3600;

/**
 * Logs the KC milestones the hiscores show, for a player who just synced
 * without kill counts, now or before. Slow, so never make a sync wait on it.
 */
export async function checkHiscoreKillCounts(
  db: Database,
  kv: KVNamespace,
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

  const cooldownKey = `hiscore-check:${player.id}`;
  if (await kv.get(cooldownKey)) return [];

  const leaderboard = getHiscoreLeaderboardForAccountType(player.accountType);
  const url = `${HISCORE_LEADERBOARDS[leaderboard].url}?player=${encodeURIComponent(player.username)}`;
  let hiscores = await fetchJson<HiscoreData>(url);
  if (hiscores === "unavailable") {
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    hiscores = await fetchJson<HiscoreData>(url);
  }

  const log = (result: string) =>
    console.log({ event: "hiscore_check", account_id: player.id, result });

  if (hiscores === "unavailable" || !hiscores) {
    const result = hiscores ?? "unranked";
    log(result);
    await kv.put(cooldownKey, result, {
      expirationTtl: hiscores
        ? UNAVAILABLE_COOLDOWN_SECONDS
        : UNRANKED_COOLDOWN_SECONDS,
    });
    return [];
  }
  // Someone else may hold the name, or the hiscores are behind: they only
  // update on logout. A later sync gets another look.
  if (!compareWithHiscores(hiscores, player.skills, {})?.claimantMatches) {
    log("xp_mismatch");
    return [];
  }
  log("checked");
  return recordHiscoreKillCounts(
    db,
    player.id,
    getHiscoreBossKillCounts(hiscores),
  );
}

/**
 * Whether Chat Commands reports kill counts. The few the plugin reads from the
 * client itself say nothing about the other bosses, so they don't count.
 */
const hasKillCounts = (killCounts: Record<string, number> = {}) =>
  Object.keys(
    getBossKillCounts(
      Object.fromEntries(
        Object.entries(killCounts).filter(
          ([key]) => !CLIENT_KILL_COUNT_KEYS.has(key),
        ),
      ),
    ),
  ).length > 0;
