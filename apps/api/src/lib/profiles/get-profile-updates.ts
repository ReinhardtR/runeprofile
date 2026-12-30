import { eq } from "drizzle-orm";

import { Database, accounts } from "@runeprofile/db";
import {
  ACHIEVEMENT_DIARIES,
  COLLECTION_LOG_ITEM_IDS,
  COMBAT_ACHIEVEMENT_TIERS,
  QUESTS,
  QuestState,
  SKILLS,
  getCollectionLogQuantityCap,
  isGroupIronman,
} from "@runeprofile/runescape";

import { getToday, getTotalsDay } from "~/lib/history/player-history";
import {
  DiffProfile,
  getDiffProfileFromCache,
  setDiffProfileCache,
} from "~/lib/profiles/diff-cache";
import { listDiaryTiers } from "~/lib/profiles/player-diaries";
import { itemColumns, listItems } from "~/lib/profiles/player-items";
import { listQuests } from "~/lib/profiles/player-quests";
import { listSkills } from "~/lib/profiles/player-skills";

export type UpdateProfileInput = {
  id: string;
  username: string;
  accountType: number;
  clan?: {
    name: string;
    rank: number;
    icon: number;
    title: string;
  };
  eventSource?: string;
  groupName?: string;
  // gim_groupsize varbit (plugin versions that report it)
  gimGroupSize?: number;
  achievementDiaryTiers: Array<{
    areaId: number;
    tierIndex: number;
    completedCount: number;
  }>;
  // id -> completedCount (legacy, from old plugin clients)
  combatAchievementTiers?: Record<number, number>;
  // varp id -> raw 32-bit value (new plugin clients)
  combatAchievementVarps?: Record<number, number>;
  // id -> quantity
  items: Record<number, number>;
  // id -> quantity obtained since the last sync, reported by the in-game loot
  // feed. Applied on top of the stored quantity instead of replacing it.
  itemDeltas?: Record<number, number>;
  // id -> state
  quests: Record<number, number>;
  // name -> xp
  skills: Record<string, number>;
};

export type ProfileUpdates = {
  id: string;
  currentProfile: DiffProfile | null;
  forceResync: boolean;
  // True when the stored items are replaced, which can be in a later sync than
  // the rest: it waits for a full clog payload.
  itemsForceResynced: boolean;
  // True when the payload's item quantities may lower stored counts: a full
  // clog transmit or a force resync. Otherwise the write only raises counts.
  itemsMayLower: boolean;
  username: string;
  pendingUsername: string | null;
  // The name in the game now, and at the last sync. Null for a new profile.
  reportedName: string;
  lastReportedName: string | null;
  // The day the stored XP and kill counts are from. Null for a new profile.
  totalsDay: string | null;
  // The day of the last numbers from the plugin, when the hiscores raised them
  // since. See `settleRaised`.
  raisedFrom: string | null;
  // Decided once, or a sync around midnight could skip closing a day.
  today: string;
  accountType: number;
  clan?: {
    name: string;
    rank: number;
    icon: number;
    title: string;
  };
  groupName?: string;
  // Undefined when the plugin didn't report it, so the stored value is kept.
  gimGroupSize?: number | null;
  // The value already on the account, for when the plugin didn't report one.
  storedGimGroupSize: number | null;
  achievementDiaryTiers: Array<{
    areaId: number;
    tier: number;
    completedCount: number;
    oldCompletedCount: number;
  }>;
  combatAchievementTiers: Array<{
    id: number;
    completedCount: number;
    oldCompletedCount: number;
  }>;
  combatAchievementVarps: {
    newVarps: Record<string, number> | null;
    oldVarps: Record<string, number> | null;
  };
  items: Array<{
    id: number;
    quantity: number;
    oldQuantity: number;
  }>;
  // Increments applied to already-obtained items, kept separate from `items`
  // because the resulting quantity is only known once the row is updated.
  itemDeltas: Array<{
    id: number;
    delta: number;
    // Where the game stops counting this item; the update never goes past it.
    cap: number;
  }>;
  quests: Array<{
    id: number;
    state: number;
    oldState: number;
  }>;
  skills: Array<{
    name: string;
    xp: number;
    oldXp: number;
  }>;
};

/**
 * Minimum number of non-zero items required for a payload to be treated as a
 * full collection log transmit. The plugin only knows the complete log after
 * the player opens it in-game; autosync batches carry few or no items, so
 * absence from a small payload means nothing.
 */
export const MINIMUM_FULL_UPDATE_ITEMS = 20;

/**
 * Largest increase a single sync may apply to one item. A well behaved client
 * reports a handful per sync; anything beyond this is a bug or a replay.
 */
export const MAX_ITEM_DELTA = 1000;

const COLLECTION_LOG_ITEM_ID_SET = new Set(COLLECTION_LOG_ITEM_IDS);

export function isFullItemPayload(items: UpdateProfileInput["items"]): boolean {
  let count = 0;
  for (const quantity of Object.values(items)) {
    if (quantity > 0) count++;
  }
  return count >= MINIMUM_FULL_UPDATE_ITEMS;
}

const STORED_ACCOUNT_COLUMNS = {
  username: true,
  pendingUsername: true,
  reportedName: true,
  updatedAt: true,
  totalsDay: true,
  forceResync: true,
  forceResyncItems: true,
  gimGroupSize: true,
} as const;

const STORED_ACCOUNT_RELATIONS = {
  hiscoreCheck: { columns: { raisedFrom: true } },
} as const;

type StoredAccount = Pick<
  typeof accounts.$inferSelect,
  keyof typeof STORED_ACCOUNT_COLUMNS
> & { hiscoreCheck: { raisedFrom: string | null } | null };

async function getProfileForDiff(
  db: Database,
  id: string,
): Promise<{ diffProfile: DiffProfile; account: StoredAccount } | null> {
  const result = await db.query.accounts.findFirst({
    where: (fields, { eq }) => eq(fields.id, id),
    columns: STORED_ACCOUNT_COLUMNS,
    with: {
      ...STORED_ACCOUNT_RELATIONS,
      playerDiaries: { columns: { tiers: true, counts: true } },
      combatAchievementTiers: {
        columns: { id: true, completedCount: true },
      },
      combatAchievementVarps: {
        columns: { varps: true },
      },
      playerItems: { columns: itemColumns },
      playerQuests: { columns: { started: true, finished: true } },
      playerSkills: { columns: { xp: true } },
    },
  });

  if (!result) return null;

  const items = await listItems(db, id, result.playerItems);

  return {
    diffProfile: {
      username: result.username,
      updatedAt: result.updatedAt,
      achievementDiaryTiers: listDiaryTiers(result.playerDiaries).map((t) => ({
        areaId: t.areaId,
        tierIndex: t.tier,
        completedCount: t.completedCount,
      })),
      combatAchievementTiers: result.combatAchievementTiers,
      combatAchievementVarps: result.combatAchievementVarps?.varps ?? null,
      items: items.map(({ id, quantity }) => ({ id, quantity })),
      quests: listQuests(result.playerQuests),
      skills: listSkills(result.playerSkills),
    },
    account: result,
  };
}

export async function getProfileUpdates(
  db: Database,
  kv: KVNamespace,
  input: UpdateProfileInput,
): Promise<ProfileUpdates> {
  // Try KV cache first, fall back to lightweight DB query
  let diffProfile: DiffProfile | null = null;
  let account: StoredAccount | null = null;

  try {
    diffProfile = await getDiffProfileFromCache(kv, input.id);
  } catch {
    // KV read failed, fall through to DB
    console.log({ event: "diff_cache_read_failed", account_id: input.id });
  }

  if (diffProfile) {
    // Validate cache against DB timestamp and check forceResync flag
    try {
      account =
        (await db.query.accounts.findFirst({
          where: eq(accounts.id, input.id),
          columns: STORED_ACCOUNT_COLUMNS,
          with: STORED_ACCOUNT_RELATIONS,
        })) ?? null;

      // The name can change without a sync, by a ban for example. So can XP, by
      // the hiscores.
      if (
        account?.updatedAt !== diffProfile.updatedAt ||
        account.username !== diffProfile.username ||
        account.hiscoreCheck?.raisedFrom
      ) {
        // Cache is inconsistent with DB — discard and fetch fresh
        console.log({
          event: "diff_cache_invalid",
          account_id: input.id,
          db_updated_at: account?.updatedAt ?? null,
          cache_updated_at: diffProfile.updatedAt,
        });
        diffProfile = null;
      }
    } catch {
      // Timestamp check failed, discard cache to be safe
      diffProfile = null;
    }
  }

  if (!diffProfile) {
    const result = await getProfileForDiff(db, input.id);

    if (result) {
      diffProfile = result.diffProfile;
      account = result.account;

      // Raised numbers can still turn out to be someone else's.
      if (!account.hiscoreCheck?.raisedFrom) {
        try {
          await setDiffProfileCache(kv, input.id, diffProfile);
        } catch {
          // Non-critical: cache will be populated after successful update
          console.log({
            event: "diff_cache_write_failed",
            account_id: input.id,
          });
        }
      }
    }
  }

  const forceResync = account?.forceResync ?? false;

  // Items can only be force resynced against a full clog payload — deleting
  // stored items missing from a partial autosync batch would wipe the log.
  const fullItemPayload = isFullItemPayload(input.items);
  const itemsForceResynced =
    (account?.forceResyncItems ?? false) && fullItemPayload;

  if (forceResync || itemsForceResynced) {
    console.log({
      event: "force_resync",
      account_id: input.id,
      profile_force_resynced: forceResync,
      items_force_resynced: itemsForceResynced,
    });
  }

  return {
    id: input.id,
    forceResync,
    itemsForceResynced,
    itemsMayLower: itemsForceResynced || fullItemPayload,
    username: input.username,
    pendingUsername: null,
    reportedName: input.username,
    lastReportedName:
      account?.reportedName ??
      account?.pendingUsername ??
      account?.username ??
      null,
    totalsDay: account && getTotalsDay(account),
    raisedFrom: account?.hiscoreCheck?.raisedFrom ?? null,
    today: getToday(),
    accountType: input.accountType,
    clan: input.clan,
    groupName: input.groupName,
    gimGroupSize: normalizeGimGroupSize(input.accountType, input.gimGroupSize),
    storedGimGroupSize: account?.gimGroupSize ?? null,
    achievementDiaryTiers: getAchievementDiaryTierUpdates({
      newData: input.achievementDiaryTiers,
      oldData: diffProfile?.achievementDiaryTiers || [],
      forceResync,
    }),
    combatAchievementTiers: getCombatAchievementTierUpdates({
      newData: input.combatAchievementTiers ?? {},
      oldData: diffProfile?.combatAchievementTiers || [],
      forceResync,
    }),
    combatAchievementVarps: {
      newVarps:
        input.combatAchievementVarps &&
        Object.keys(input.combatAchievementVarps).length > 0
          ? Object.fromEntries(
              Object.entries(input.combatAchievementVarps).map(([k, v]) => [
                String(k),
                v,
              ]),
            )
          : null,
      oldVarps:
        diffProfile?.combatAchievementVarps &&
        Object.keys(diffProfile.combatAchievementVarps).length > 0
          ? diffProfile.combatAchievementVarps
          : null,
    },
    items: getItemUpdates({
      newData: input.items,
      oldData: diffProfile?.items || [],
      forceResync: itemsForceResynced,
      isFullPayload: fullItemPayload,
    }),
    itemDeltas: getItemDeltaUpdates({
      newDeltas: input.itemDeltas,
      items: input.items,
      forceResync: itemsForceResynced,
    }),
    quests: getQuestUpdates({
      newData: input.quests,
      oldData: diffProfile?.quests || [],
      forceResync,
    }),
    skills: getSkillUpdates({
      newData: input.skills,
      oldData: diffProfile?.skills || [],
      forceResync,
    }),
    currentProfile: diffProfile,
  };
}

// Largest value stored; the column is a smallint and real groups max out at 5.
const MAX_STORED_GIM_GROUP_SIZE = 255;

/**
 * The group size to store, or undefined to keep the stored one. The varbit
 * only means something for Group Ironmen, so other accounts store null. 0 is
 * kept as-is for GIMs (e.g. a player who left their group) and, as in-game,
 * exempts nothing. Values that can't be a group size are ignored rather than
 * failing the whole update.
 */
export function normalizeGimGroupSize(
  accountType: number,
  gimGroupSize: number | undefined,
): number | null | undefined {
  if (gimGroupSize === undefined) return undefined;
  if (!isGroupIronman(accountType)) return null;
  if (gimGroupSize < 0 || gimGroupSize > MAX_STORED_GIM_GROUP_SIZE) {
    return undefined;
  }
  return gimGroupSize;
}

export function getAchievementDiaryTierUpdates({
  newData,
  oldData,
  forceResync,
}: {
  newData: UpdateProfileInput["achievementDiaryTiers"];
  oldData: DiffProfile["achievementDiaryTiers"];
  forceResync?: boolean;
}): ProfileUpdates["achievementDiaryTiers"] {
  const updates: ProfileUpdates["achievementDiaryTiers"] = [];

  for (const diary of ACHIEVEMENT_DIARIES) {
    for (const [tierIndex] of diary.tiers.entries()) {
      const newTier = newData.find(
        (t) => t.areaId === diary.id && t.tierIndex === tierIndex,
      );
      if (!newTier) continue;

      const oldTier = oldData.find(
        (t) => t.areaId === diary.id && t.tierIndex === tierIndex,
      );
      if (newTier.completedCount === 0 && !(forceResync && oldTier)) continue;
      if (oldTier && oldTier.completedCount === newTier.completedCount) {
        continue;
      }
      if (
        oldTier &&
        oldTier.completedCount > newTier.completedCount &&
        !forceResync
      ) {
        continue;
      }

      updates.push({
        areaId: diary.id,
        tier: tierIndex,
        completedCount: newTier.completedCount,
        oldCompletedCount: oldTier?.completedCount || 0,
      });
    }
  }

  return updates;
}

export function getCombatAchievementTierUpdates({
  newData,
  oldData,
  forceResync,
}: {
  newData: UpdateProfileInput["combatAchievementTiers"];
  oldData: DiffProfile["combatAchievementTiers"];
  forceResync?: boolean;
}): ProfileUpdates["combatAchievementTiers"] {
  const updates: ProfileUpdates["combatAchievementTiers"] = [];
  if (!newData) return updates;

  for (const tier of COMBAT_ACHIEVEMENT_TIERS) {
    const newCompletedCount = newData[tier.id];
    if (newCompletedCount === undefined) {
      continue;
    }

    const oldTier = oldData.find((t) => t.id === tier.id);
    if (newCompletedCount === 0 && !(forceResync && oldTier)) {
      continue;
    }
    if (oldTier && oldTier.completedCount === newCompletedCount) {
      continue;
    }
    if (oldTier && oldTier.completedCount > newCompletedCount && !forceResync) {
      continue;
    }

    updates.push({
      id: tier.id,
      completedCount: newCompletedCount,
      oldCompletedCount: oldTier?.completedCount || 0,
    });
  }

  return updates;
}

export function getItemUpdates({
  newData,
  oldData,
  forceResync,
  isFullPayload,
}: {
  newData: UpdateProfileInput["items"];
  oldData: DiffProfile["items"];
  forceResync?: boolean;
  /** True when the payload is a complete clog transmit (see isFullItemPayload). */
  isFullPayload?: boolean;
}): ProfileUpdates["items"] {
  const updates: ProfileUpdates["items"] = [];

  for (const itemId of COLLECTION_LOG_ITEM_IDS) {
    const newQuantity = newData[itemId] ?? 0;
    // Absence only means "not obtained" during a force resync, where the
    // caller has verified the payload is a full clog transmit. A quantity of
    // zero then emits a deletion for the stored item.
    if (newQuantity === 0 && !forceResync) {
      continue;
    }

    const oldItem = oldData.find((item) => item.id === itemId);
    if (newQuantity === 0 && !oldItem) {
      continue;
    }
    if (oldItem && oldItem.quantity === newQuantity) {
      continue;
    }
    // Only a complete clog transmit is authoritative enough to lower a count.
    // A partial autosync reporting a stale quantity would otherwise undo the
    // increases applied from the loot feed.
    if (
      oldItem &&
      oldItem.quantity > newQuantity &&
      !forceResync &&
      !isFullPayload
    ) {
      continue;
    }

    updates.push({
      id: itemId,
      quantity: newQuantity,
      oldQuantity: oldItem?.quantity || 0,
    });
  }

  return updates;
}

/**
 * Turns reported quantity increases into updates for items the profile already
 * knows were obtained.
 *
 * The loot feed proves an item was looted, not that the collection log credited
 * it, so deltas are never allowed to create a row — first obtains stay the job
 * of the in-game collection log notification. Being wrong is therefore limited
 * to an inflated count on an already obtained item, which the next full clog
 * transmit corrects. Increases stop at the item's cap, and items the log
 * counts once are skipped, so a duplicate never shows a count the game can't.
 */
export function getItemDeltaUpdates({
  newDeltas,
  items,
  forceResync,
}: {
  newDeltas: UpdateProfileInput["itemDeltas"];
  items: UpdateProfileInput["items"];
  forceResync?: boolean;
}): ProfileUpdates["itemDeltas"] {
  // A force resync replaces quantities outright, so deltas would fight it
  if (!newDeltas || forceResync) {
    return [];
  }

  const updates: ProfileUpdates["itemDeltas"] = [];

  for (const [rawId, rawDelta] of Object.entries(newDeltas)) {
    const id = Number(rawId);
    if (!COLLECTION_LOG_ITEM_ID_SET.has(id)) {
      continue;
    }
    // The payload's own quantity comes from the collection log itself, so it
    // wins over anything inferred from loot. A well behaved client resolves this
    // before sending and never puts an item in both, so this is a safety net.
    if (items[id] !== undefined) {
      console.log({
        event: "item_delta_ignored",
        reason: "payload_carries_quantity",
        item_id: id,
      });
      continue;
    }

    const delta = Math.floor(rawDelta);
    if (!Number.isFinite(delta) || delta < 1) {
      continue;
    }

    const cap = getCollectionLogQuantityCap(id);
    if (cap <= 1) {
      continue;
    }

    updates.push({ id, delta: Math.min(delta, MAX_ITEM_DELTA), cap });
  }

  return updates;
}

// Quests whose id changed, new id -> previous id. Daddy's Home went from a
// miniquest (21) to a quest (17229). The previous id stands in for the new one
// when it's missing, so outdated plugins still record progress, and profiles
// whose stored or cached state predates the migration aren't treated as
// completing the quest again.
export const RENAMED_QUEST_IDS = new Map<number, number>([[17229, 21]]);

const QUEST_STATES = new Set<number>(Object.values(QuestState));

export function getQuestUpdates({
  newData,
  oldData,
  forceResync,
}: {
  newData: UpdateProfileInput["quests"];
  oldData: DiffProfile["quests"];
  forceResync?: boolean;
}): ProfileUpdates["quests"] {
  const updates: ProfileUpdates["quests"] = [];

  for (const quest of QUESTS) {
    const previousId = RENAMED_QUEST_IDS.get(quest.id);

    const newState =
      newData[quest.id] ??
      (previousId !== undefined ? newData[previousId] : undefined);
    if (newState === undefined || !QUEST_STATES.has(newState)) {
      continue;
    }

    const oldQuest =
      oldData.find((q) => q.id === quest.id) ??
      (previousId !== undefined
        ? oldData.find((q) => q.id === previousId)
        : undefined);
    if (newState === 0 && !(forceResync && oldQuest)) {
      continue;
    }
    if (oldQuest && oldQuest.state === newState) {
      continue;
    }
    if (oldQuest && oldQuest.state > newState && !forceResync) {
      continue;
    }

    updates.push({
      id: quest.id,
      state: newState,
      oldState: oldQuest?.state || 0,
    });
  }

  return updates;
}

export function getSkillUpdates({
  newData,
  oldData,
  forceResync,
}: {
  newData: UpdateProfileInput["skills"];
  oldData: DiffProfile["skills"];
  forceResync?: boolean;
}): ProfileUpdates["skills"] {
  const updates: ProfileUpdates["skills"] = [];

  for (const skillName of SKILLS) {
    const newXp = newData[skillName];
    if (newXp === undefined) {
      continue;
    }

    const oldSkill = oldData.find((skill) => skill.name === skillName);
    if (newXp === 0 && !(forceResync && oldSkill)) {
      continue;
    }
    if (oldSkill && oldSkill.xp >= newXp && !forceResync) {
      continue;
    }
    if (oldSkill && oldSkill.xp === newXp) {
      continue;
    }

    updates.push({
      name: skillName,
      xp: newXp,
      oldXp: oldSkill?.xp || 0,
    });
  }

  return updates;
}
