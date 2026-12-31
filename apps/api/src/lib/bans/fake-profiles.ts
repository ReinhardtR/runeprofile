import { eq, sql } from "drizzle-orm";

import { Database, accounts, lower, refusedProfiles } from "@runeprofile/db";
import {
  FakeProfile,
  FakeSign,
  HISCORE_LEADERBOARDS,
  HiscoreData,
  QUESTS,
  QuestState,
  getHiscoreLeaderboardForAccountType,
  getLevelXpThreshold,
} from "@runeprofile/runescape";

import { banAccount } from "~/lib/bans/bans";
import {
  RuneProfileNotRealGameError,
  RuneProfileUnverifiedError,
} from "~/lib/errors";
import { fetchJson } from "~/lib/fetch-json";
import {
  OwnerNewsEnv,
  announceAutomaticBan,
  announceRefusedProfile,
} from "~/lib/owner-news";
import { SkillXp, compareWithHiscores } from "~/lib/profiles/name-ownership";

/**
 * Keeps out profiles from private servers, where the plugin also works.
 *
 * Only new profiles are looked at, and only two things the real game can't
 * produce count. The same data can still come from a real player: plugin
 * versions before 2.2.2 also synced on special worlds, such as Deadman, where
 * people start with made-up stats. So a refusal is not held against anyone. As
 * soon as the account syncs normal data it gets its profile. It is only banned
 * if that keeps not happening, and the hiscores never knew the name.
 */
const MIN_SKILLS_SET_TO_99 = 10;
const BAN_MIN_DAYS_REFUSED = 3;
const BAN_MIN_DAYS_SINCE_FIRST = 7;

const XP_AT_99 = getLevelXpThreshold(99);
const getQuestId = (name: string) => {
  const quest = QUESTS.find((quest) => quest.name === name);
  if (!quest) throw new Error(`Unknown quest: ${name}`);
  return quest.id;
};
const DESERT_TREASURE = getQuestId("Desert Treasure I");
const TEMPLE_OF_IKOV = getQuestId("Temple of Ikov");

type NewProfile = {
  id: string;
  username: string;
  accountType: number;
  skills: SkillXp;
  quests: Record<number, number>;
  items: Record<number, number>;
  clan?: { name: string };
};

export function getFakeSign({
  skills,
  quests,
}: Pick<NewProfile, "skills" | "quests">): FakeSign | null {
  const setTo99 = Object.values(skills).filter((xp) => xp === XP_AT_99);
  if (setTo99.length >= MIN_SKILLS_SET_TO_99) return "skills_set_to_99";

  const ikov = quests[TEMPLE_OF_IKOV];
  if (
    quests[DESERT_TREASURE] === QuestState.FINISHED &&
    ikov !== undefined &&
    ikov !== QuestState.FINISHED
  ) {
    return "impossible_quests";
  }
  return null;
}

async function fetchHiscores(username: string, accountType: number) {
  const boards = new Set([
    getHiscoreLeaderboardForAccountType(accountType),
    "normal" as const,
  ]);
  const results = await Promise.all(
    [...boards].map((board) =>
      fetchJson<HiscoreData>(
        `${HISCORE_LEADERBOARDS[board].url}?player=${encodeURIComponent(username)}`,
      ),
    ),
  );
  return {
    found: results.filter(
      (result) => result && result !== "unavailable",
    ) as HiscoreData[],
    isComplete: !results.includes("unavailable"),
  };
}

/** Only its own numbers and those of the hiscores, for in our own Discord. */
async function getReport(
  db: Database,
  profile: NewProfile,
  sign: FakeSign,
  hiscores: HiscoreData | undefined,
): Promise<FakeProfile> {
  const sameNameUpdatedAt = await db
    .select({ updatedAt: accounts.updatedAt })
    .from(accounts)
    .where(eq(lower(accounts.username), profile.username.toLowerCase()))
    .then(([holder]) => (holder ? new Date(holder.updatedAt) : null))
    // They are only told of once, so rather without it than never.
    .catch((error) => {
      console.error({ event: "refused_name_lookup_failed", error });
      return undefined;
    });
  return { ...profile, sign, hiscores: hiscores ?? null, sameNameUpdatedAt };
}

/** Throws when a profile that doesn't exist yet should not be made. */
export async function refuseFakeProfile(
  env: Pick<Env, "BUCKET" | "KV">,
  db: Database,
  profile: NewProfile,
  waitUntil: (work: Promise<unknown>) => void,
) {
  const { id, username } = profile;
  const [before] = await db
    .select()
    .from(refusedProfiles)
    .where(eq(refusedProfiles.accountId, id));
  if (before?.isAllowed) return;

  const sign = getFakeSign(profile);
  if (!sign) return;

  const hiscores = await fetchHiscores(username, profile.accountType);
  const isBackedUp = hiscores.found.some(
    (data) => compareWithHiscores(data, profile.skills, {})?.claimantMatches,
  );
  if (isBackedUp) return;
  if (!hiscores.isComplete) throw RuneProfileUnverifiedError;

  const isOnHiscores = hiscores.found.length > 0;
  const [refused] = await db
    .insert(refusedProfiles)
    .values({ accountId: id, username, sign, isOnHiscores })
    .onConflictDoUpdate({
      target: refusedProfiles.accountId,
      set: {
        username,
        sign,
        isOnHiscores: sql`${refusedProfiles.isOnHiscores} or excluded.is_on_hiscores`,
        days: sql`${refusedProfiles.days} + (${refusedProfiles.lastRefusedAt}::date < now()::date)::int`,
        lastRefusedAt: sql`now()`,
      },
    })
    .returning({
      isOnHiscores: refusedProfiles.isOnHiscores,
      isAllowed: refusedProfiles.isAllowed,
      days: refusedProfiles.days,
      isOldEnough: sql<boolean>`${refusedProfiles.firstRefusedAt} <= now() - make_interval(days => ${BAN_MIN_DAYS_SINCE_FIRST})`,
    });
  console.log({ event: "profile_refused", account_id: id, sign, isOnHiscores });

  if (
    refused &&
    !refused.isAllowed &&
    !refused.isOnHiscores &&
    refused.days >= BAN_MIN_DAYS_REFUSED &&
    refused.isOldEnough
  ) {
    await banAccount(env, db, {
      accountId: id,
      username,
      reason: "private_server",
      isAutomatic: true,
      deletesProfile: false,
    });
    const { days } = refused;
    waitUntil(
      getReport(db, profile, sign, hiscores.found[0]).then((report) =>
        announceAutomaticBan(env as OwnerNewsEnv, username, report, days),
      ),
    );
  } else if (!before) {
    waitUntil(
      getReport(db, profile, sign, hiscores.found[0]).then((report) =>
        announceRefusedProfile(
          env as OwnerNewsEnv,
          username,
          report,
          isOnHiscores
            ? "Gets a profile once it syncs normal data. Never banned by itself, because the hiscores know the name."
            : `Gets a profile once it syncs normal data. Banned if this happens on ${BAN_MIN_DAYS_REFUSED} different days, at least ${BAN_MIN_DAYS_SINCE_FIRST} days after today.`,
        ),
      ),
    );
  }
  throw RuneProfileNotRealGameError;
}
