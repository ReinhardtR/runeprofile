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
  KcMilestoneEvent,
  getBossKillCounts,
  getHiscoreBossKillCounts,
  getHiscoreLeaderboardForAccountType,
} from "@runeprofile/runescape";

import { sendActivityMessages } from "~/internal/discord/messages/send";
import { recordHiscoreKillCounts } from "~/lib/boss-records/boss-records";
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
  // Every sync of such a player gets here, so only write when there is
  // something to plan.
  const [stored] = await db
    .select({
      killCounts: bossRecords.killCounts,
      nextCheckAt: hiscoreChecks.nextCheckAt,
    })
    .from(accounts)
    .leftJoin(bossRecords, eq(bossRecords.accountId, accounts.id))
    .leftJoin(hiscoreChecks, eq(hiscoreChecks.accountId, accounts.id))
    .where(eq(accounts.id, accountId));
  if (!stored || stored.nextCheckAt) return;
  if (hasKillCounts(stored.killCounts ?? undefined)) return;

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
          const storedXp = xpByAccount.get(check.accountId) ?? {};
          return { check, ...(await runCheck(db, check, storedXp)) };
        } catch (error) {
          console.error("Failed to check the hiscores:", error);
          // Or it would stay due, and be first in line, forever.
          await retryCheck(db, check).catch(() => {});
          return { check, outcome: "error" };
        }
      }),
    );
    for (const { check, outcome, milestones } of results) {
      outcomes[outcome] = (outcomes[outcome] ?? 0) + 1;
      // One at a time: drawing cards side by side runs out of memory.
      if (milestones?.length) await postMilestones(db, env, check, milestones);
    }
    // The hiscores are down. Leave the rest for the next run rather than
    // spend their attempts.
    if (results.every(({ outcome }) => outcome === "unavailable")) break;
  }
  console.log({ event: "hiscore_checks", due: due.length, ...outcomes });
}

async function runCheck(
  db: Database,
  check: DueCheck,
  storedXp: SkillXp,
): Promise<{ outcome: string; milestones?: KcMilestoneEvent[] }> {
  const { accountId, username, accountType } = check;

  // The plugin has started reporting kill counts since.
  if (hasKillCounts(check.killCounts ?? undefined)) {
    await db
      .delete(hiscoreChecks)
      .where(eq(hiscoreChecks.accountId, accountId));
    return { outcome: "not_needed" };
  }

  const leaderboard = getHiscoreLeaderboardForAccountType(accountType);
  const hiscores = await fetchJson<HiscoreData>(
    `${HISCORE_LEADERBOARDS[leaderboard].url}?player=${encodeURIComponent(username)}`,
  );
  if (hiscores === "unavailable") {
    await retryCheck(db, check);
    return { outcome: "unavailable" };
  }
  if (!hiscores) {
    await finishCheck(db, accountId);
    return { outcome: "unranked" };
  }
  // Someone else may hold the name now, or the hiscores are still behind.
  if (!compareWithHiscores(hiscores, storedXp, {})?.claimantMatches) {
    await retryCheck(db, check);
    return { outcome: "xp_mismatch" };
  }

  const milestones = await recordHiscoreKillCounts(
    db,
    accountId,
    getHiscoreBossKillCounts(hiscores),
  );
  await finishCheck(db, accountId);
  return { outcome: "checked", milestones };
}

async function postMilestones(
  db: Database,
  env: Env,
  check: DueCheck,
  milestones: KcMilestoneEvent[],
) {
  try {
    await sendActivityMessages({
      db,
      discordToken: env.DISCORD_TOKEN,
      discordApplicationId: env.DISCORD_APPLICATION_ID,
      activities: milestones,
      accountId: check.accountId,
      rsn: check.username,
      accountType: AccountTypes[check.accountType],
      clanName: check.clanName,
      bucket: env.BUCKET,
      kv: env.KV,
    });
  } catch (error) {
    console.error("Failed to post KC milestones:", error);
  }
}

/**
 * Clears the plan, unless the player synced so recently that the hiscores may
 * not have shown it yet: syncs do not plan a check while one is planned.
 */
async function finishCheck(db: Database, accountId: string) {
  await db
    .update(hiscoreChecks)
    .set({
      nextCheckAt: sql`(
        select now() + ${MIN_TIME_BETWEEN_CHECKS}::interval from ${accounts}
        where ${accounts.id} = ${accountId}
        and ${accounts.updatedAt} > now() - ${FIRST_CHECK_DELAY}::interval
      )`,
      failedAttempts: 0,
      lastFinishedAt: sql`now()`,
    })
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
