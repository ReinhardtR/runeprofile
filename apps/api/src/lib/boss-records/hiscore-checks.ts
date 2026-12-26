import { asc, eq, inArray, lte, sql } from "drizzle-orm";

import {
  Database,
  accounts,
  bossRecords,
  hiscoreChecks,
  skills,
} from "@runeprofile/db";
import {
  AccountTypes,
  HISCORE_LEADERBOARDS,
  HiscoreData,
  getBossKillCounts,
  getHiscoreBossKillCounts,
  getHiscoreLeaderboardForAccountType,
} from "@runeprofile/runescape";

import { sendActivityMessages } from "~/internal/discord/messages/send";
import {
  getBossRecords,
  recordHiscoreKillCounts,
} from "~/lib/boss-records/boss-records";
import { fetchJson } from "~/lib/fetch-json";
import { SkillXp, compareWithHiscores } from "~/lib/profiles/name-ownership";

// The hiscores update on logout, so right after a sync is too early.
const FIRST_CHECK_DELAY = "10 minutes";
const MIN_TIME_BETWEEN_CHECKS = "1 hour";
/** Waits after each failed attempt; when they run out, we give up. */
const RETRY_DELAYS = ["10 minutes", "1 hour", "6 hours"];

const CHECKS_PER_RUN = 100;
const CONCURRENT_CHECKS = 5;

/**
 * Plans a hiscores check for a player who just synced without kill counts,
 * now or before. One already planned is left alone, retries included.
 */
export async function scheduleHiscoreCheck(
  db: Database,
  accountId: string,
  reportedKillCounts: Record<string, number> | undefined,
): Promise<void> {
  if (hasKillCounts(reportedKillCounts)) return;
  const stored = await getBossRecords(db, accountId);
  if (hasKillCounts(stored?.killCounts)) return;

  const soon = sql`now() + ${FIRST_CHECK_DELAY}::interval`;
  await db
    .insert(hiscoreChecks)
    .values({ accountId, nextCheckAt: soon })
    .onConflictDoUpdate({
      target: hiscoreChecks.accountId,
      set: {
        nextCheckAt: sql`greatest(${soon}, ${hiscoreChecks.lastFinishedAt} + ${MIN_TIME_BETWEEN_CHECKS}::interval)`,
      },
      setWhere: sql`${hiscoreChecks.nextCheckAt} is null`,
    });
}

const hasKillCounts = (killCounts: Record<string, number> | undefined) =>
  Object.keys(getBossKillCounts(killCounts ?? {})).length > 0;

type DueCheck = Awaited<ReturnType<typeof getDueChecks>>[number];

function getDueChecks(db: Database) {
  return db
    .select({
      accountId: accounts.id,
      username: accounts.username,
      accountType: accounts.accountType,
      clanName: accounts.clanName,
      killCounts: bossRecords.killCounts,
      failedAttempts: hiscoreChecks.failedAttempts,
    })
    .from(hiscoreChecks)
    .innerJoin(accounts, eq(accounts.id, hiscoreChecks.accountId))
    .leftJoin(bossRecords, eq(bossRecords.accountId, hiscoreChecks.accountId))
    .where(lte(hiscoreChecks.nextCheckAt, sql`now()`))
    .orderBy(asc(hiscoreChecks.nextCheckAt))
    .limit(CHECKS_PER_RUN);
}

/** Does the checks that are due. Runs from the cron. */
export async function runHiscoreChecks(db: Database, env: Env): Promise<void> {
  const due = await getDueChecks(db);
  if (due.length === 0) return;

  const skillRows = await db
    .select()
    .from(skills)
    .where(
      inArray(
        skills.accountId,
        due.map((check) => check.accountId),
      ),
    );
  const xpByAccount = new Map<string, SkillXp>();
  for (const { accountId, name, xp } of skillRows) {
    xpByAccount.set(accountId, { ...xpByAccount.get(accountId), [name]: xp });
  }

  const outcomes: Record<string, number> = {};
  for (let i = 0; i < due.length; i += CONCURRENT_CHECKS) {
    const results = await Promise.all(
      due.slice(i, i + CONCURRENT_CHECKS).map(async (check) => {
        try {
          return await runCheck(
            db,
            env,
            check,
            xpByAccount.get(check.accountId) ?? {},
          );
        } catch (error) {
          console.error("Failed to check the hiscores:", error);
          return "error";
        }
      }),
    );
    for (const result of results) {
      outcomes[result] = (outcomes[result] ?? 0) + 1;
    }
    // The hiscores are down. Leave the rest for the next run rather than
    // spend their attempts.
    if (results.every((result) => result === "unavailable")) break;
  }
  console.log({ event: "hiscore_checks", due: due.length, ...outcomes });
}

async function runCheck(
  db: Database,
  env: Env,
  check: DueCheck,
  storedXp: SkillXp,
): Promise<string> {
  const { accountId, username, accountType } = check;

  // The plugin has started reporting kill counts since.
  if (hasKillCounts(check.killCounts ?? undefined)) {
    await finishCheck(db, accountId);
    return "not_needed";
  }

  const leaderboard = getHiscoreLeaderboardForAccountType(accountType);
  const hiscores = await fetchJson<HiscoreData>(
    `${HISCORE_LEADERBOARDS[leaderboard].url}?player=${encodeURIComponent(username)}`,
  );
  if (hiscores === "unavailable") {
    await retryCheck(db, check);
    return "unavailable";
  }
  if (!hiscores) {
    await finishCheck(db, accountId);
    return "unranked";
  }
  // Someone else may hold the name now, or the hiscores are still behind.
  if (!compareWithHiscores(hiscores, storedXp, {})?.claimantMatches) {
    await retryCheck(db, check);
    return "xp_mismatch";
  }

  const milestones = await recordHiscoreKillCounts(
    db,
    accountId,
    getHiscoreBossKillCounts(hiscores),
  );
  await finishCheck(db, accountId);
  if (milestones.length === 0) return "checked";

  await sendActivityMessages({
    db,
    discordToken: env.DISCORD_TOKEN,
    discordApplicationId: env.DISCORD_APPLICATION_ID,
    activities: milestones,
    accountId,
    rsn: username,
    accountType: AccountTypes[accountType],
    clanName: check.clanName,
    bucket: env.BUCKET,
    kv: env.KV,
  });
  return "milestone";
}

async function finishCheck(db: Database, accountId: string) {
  await db
    .update(hiscoreChecks)
    .set({ nextCheckAt: null, failedAttempts: 0, lastFinishedAt: sql`now()` })
    .where(eq(hiscoreChecks.accountId, accountId));
}

async function retryCheck(
  db: Database,
  { accountId, failedAttempts }: DueCheck,
) {
  const delay = RETRY_DELAYS[failedAttempts];
  if (!delay) return finishCheck(db, accountId);
  await db
    .update(hiscoreChecks)
    .set({
      nextCheckAt: sql`now() + ${delay}::interval`,
      failedAttempts: failedAttempts + 1,
    })
    .where(eq(hiscoreChecks.accountId, accountId));
}
