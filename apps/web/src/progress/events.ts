import type { Progress as ProgressData } from "@runeprofile/contract/site/profiles";
import {
  getAchievementDiaryAreaName,
  getAchievementDiaryTierName,
} from "@runeprofile/runescape/achievement-diaries";
import { COLLECTION_LOG_ITEMS } from "@runeprofile/runescape/collection-log";
import { getCombatAchievementTierName } from "@runeprofile/runescape/combat-achievements";
import { getKcBossName } from "@runeprofile/runescape/kc-milestones";
import { QuestDifficulty, getQuestById } from "@runeprofile/runescape/quests";
import { formatAmount, plural } from "@runeprofile/ui/numbers";

type ApiEvent = ProgressData["events"][number];

export type EventIcon =
  | { readonly type: "skill" | "boss"; readonly name: string }
  | { readonly type: "item"; readonly itemId: number }
  | { readonly type: "combat-achievements"; readonly tierId: number }
  | { readonly type: "quest" | "diary" | "maxed" };

export interface ProgressEvent {
  readonly key: string;
  readonly day: number;
  readonly text: string;
  readonly icon: EventIcon;
  /** The bigger, the more it matters. */
  readonly weight: number;
  /** Where on the page it belongs. */
  readonly group: "milestone" | "drop" | "kills";
  /** The skill or boss it is about, and the level, XP or kill count reached. */
  readonly about?: { readonly id: string; readonly reached: number };
  readonly isLevel?: boolean;
  /** What it is worth in gp. */
  readonly value?: number | undefined;
  readonly itemId?: number;
}

const HARD_QUESTS: ReadonlyArray<number | undefined> = [
  QuestDifficulty.MASTER,
  QuestDifficulty.GRANDMASTER,
];

const toEvent = (
  event: ApiEvent,
): Omit<ProgressEvent, "key" | "day"> | undefined => {
  switch (event.type) {
    case "level_up": {
      const { name, level } = event.data;
      return {
        text: `Level ${level} ${name}`,
        icon: { type: "skill", name },
        weight: level === 99 ? 100 : level >= 90 ? 18 : 4,
        group: "milestone",
        about: { id: name, reached: level },
        isLevel: true,
      };
    }
    case "xp_milestone": {
      const { name, xp } = event.data;
      return {
        text: `${formatAmount(xp)} ${name} XP`,
        icon: { type: "skill", name },
        weight: xp >= 50_000_000 ? 70 : 30,
        group: "milestone",
        about: { id: name, reached: xp },
      };
    }
    case "maxed":
      return {
        text: "Maxed all skills",
        icon: { type: "maxed" },
        weight: 110,
        group: "milestone",
      };
    case "quest_completed": {
      const quest = getQuestById(event.data.questId);
      return {
        text: quest?.name ?? "A quest",
        icon: { type: "quest" },
        weight: HARD_QUESTS.includes(quest?.difficulty) ? 35 : 8,
        group: "milestone",
      };
    }
    case "achievement_diary_tier_completed": {
      const { areaId, tier } = event.data;
      const names = [
        getAchievementDiaryTierName(tier),
        getAchievementDiaryAreaName(areaId),
      ];
      return {
        text: [...names, "diary"].filter(Boolean).join(" "),
        icon: { type: "diary" },
        weight: tier === 3 ? 50 : 12,
        group: "milestone",
      };
    }
    case "combat_achievement_tier_reached": {
      const { tierId } = event.data;
      return {
        text: `${getCombatAchievementTierName(tierId) ?? "New"} combat achievements`,
        icon: { type: "combat-achievements", tierId },
        weight: 60,
        group: "milestone",
      };
    }
    case "kc_milestone": {
      const { boss, kc } = event.data;
      const name = getKcBossName(boss);
      return {
        text:
          kc === 1 ? `First ${name} kill` : `${plural(kc, "kill")} at ${name}`,
        icon: { type: "boss", name: boss },
        weight: 10,
        group: "kills",
        about: { id: boss, reached: kc },
      };
    }
    case "pet_obtained": {
      const { itemId, count } = event.data;
      const name = COLLECTION_LOG_ITEMS[itemId] ?? "Unknown pet";
      return {
        text: count > 1 ? `${name} (pet number ${count})` : `${name} (new pet)`,
        icon: { type: "item", itemId },
        weight: 90,
        group: "drop",
        itemId,
      };
    }
    case "valuable_drop": {
      const { itemId, value } = event.data;
      return {
        text: event.itemName ?? "Valuable drop",
        icon: { type: "item", itemId },
        // 1M gives 42, 1B 63.
        weight: Math.log10(value) * 7,
        group: "drop",
        itemId,
        value,
      };
    }
    default:
      return undefined;
  }
};

/** Newest first, like they come in. */
export const toEvents = (
  events: ReadonlyArray<ApiEvent>,
): ReadonlyArray<ProgressEvent> => {
  const result = new Map<string, ProgressEvent>();
  events.forEach((apiEvent, index) => {
    const event = toEvent(apiEvent);
    if (!event) return;
    const next = { ...event, key: `${index}`, day: apiEvent.day };
    // A pet can also be a valuable drop. That is one thing, not two.
    const drop = `${next.day} ${next.itemId}`;
    const same = next.itemId === undefined ? undefined : result.get(drop);
    if (same && (same.value === undefined) !== (next.value === undefined)) {
      const [pet, valuable] =
        same.value === undefined ? [same, next] : [next, same];
      result.set(drop, { ...pet, key: same.key, value: valuable.value });
      return;
    }
    result.set(next.itemId === undefined || same ? next.key : drop, next);
  });
  return [...result.values()];
};
