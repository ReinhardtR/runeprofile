import { Array, Equal, Record, Schema } from "effect";

import { isGroupIronman } from "@runeprofile/runescape/account-types";
import { ACHIEVEMENT_DIARIES } from "@runeprofile/runescape/achievement-diaries";
import { COLLECTION_LOG_ITEM_IDS } from "@runeprofile/runescape/collection-log";
import { getCollectionLogQuantityCap } from "@runeprofile/runescape/collection-log-quantity-caps";
import { COMBAT_ACHIEVEMENT_TIERS } from "@runeprofile/runescape/combat-achievements";
import { QUESTS, QuestState } from "@runeprofile/runescape/quests";
import { SKILLS } from "@runeprofile/runescape/skills";

/** By id, or by the name of a skill. */
export type Numbers = { readonly [id: string]: number };

/** What a player has done so far. KV has it in this shape too. */
export const Progress = Schema.Struct({
  achievementDiaryTiers: Schema.Array(
    Schema.Struct({
      areaId: Schema.Finite,
      tierIndex: Schema.Finite,
      completedCount: Schema.Finite,
    }),
  ),
  /** From plugins that don't send the varps yet. */
  combatAchievementTiers: Schema.Array(
    Schema.Struct({ id: Schema.Finite, completedCount: Schema.Finite }),
  ),
  /** The tasks, one per bit. */
  combatAchievementVarps: Schema.NullOr(
    Schema.Record(Schema.String, Schema.Finite),
  ),
  items: Schema.Array(
    Schema.Struct({ id: Schema.Finite, quantity: Schema.Finite }),
  ),
  quests: Schema.Array(
    Schema.Struct({ id: Schema.Finite, state: Schema.Finite }),
  ),
  skills: Schema.Array(
    Schema.Struct({ name: Schema.String, xp: Schema.Finite }),
  ),
});
export type Progress = typeof Progress.Type;

export const NO_PROGRESS: Progress = {
  achievementDiaryTiers: [],
  combatAchievementTiers: [],
  combatAchievementVarps: null,
  items: [],
  quests: [],
  skills: [],
};

/** What the plugin says a player has. It can leave out anything. */
export interface ProgressReport {
  readonly achievementDiaryTiers: Progress["achievementDiaryTiers"];
  readonly combatAchievementTiers?: Numbers;
  readonly combatAchievementVarps: Numbers;
  readonly items: Numbers;
  readonly quests: Numbers;
  readonly skills: Numbers;
}

export interface Change<Id = number> {
  readonly id: Id;
  /** 0 when there was nothing yet. */
  readonly from: number;
  readonly to: number;
}

export interface Changes {
  /** By the area times ten, plus the tier. */
  readonly diaryTiers: ReadonlyArray<Change>;
  readonly combatTiers: ReadonlyArray<Change>;
  /** All of them, when one changed. */
  readonly combatVarps: Numbers | null;
  /** To 0 for one that has to go. */
  readonly items: ReadonlyArray<Change>;
  readonly quests: ReadonlyArray<Change>;
  readonly skills: ReadonlyArray<Change<string>>;
}

/**
 * The plugin knows the whole log once the player opened it in the game. Without
 * that it sends a few items, and then a missing one means nothing.
 */
const MIN_ITEMS_OF_A_WHOLE_LOG = 20;

export const loggedIn = (items: Numbers) =>
  Object.values(items).filter((quantity) => quantity > 0).length;

export const isWholeLog = (items: Numbers) =>
  loggedIn(items) >= MIN_ITEMS_OF_A_WHOLE_LOG;

const changesOf = <Id extends string | number>(
  ids: ReadonlyArray<Id>,
  reported: (id: Id) => number | undefined,
  saved: ReadonlyMap<Id, number>,
  { mayLower }: { readonly mayLower: boolean },
): ReadonlyArray<Change<Id>> =>
  ids.flatMap((id) => {
    const to = reported(id);
    if (to === undefined) return [];
    const from = saved.get(id);
    const isNews =
      from === undefined ? to !== 0 : mayLower ? to !== from : to > from;
    return isNews ? [{ id, from: from ?? 0, to }] : [];
  });

/** To remember that the plugin did tell, unlike of a skill it doesn't know. */
const firstZeros = (
  saved: Progress["skills"],
  reported: Numbers,
): ReadonlyArray<Change<string>> => {
  const known = new Set(saved.map(({ name }) => name));
  return isLoading(reported)
    ? []
    : SKILLS.filter((name) => reported[name] === 0 && !known.has(name)).map(
        (id) => ({ id, from: 0, to: 0 }),
      );
};

const DIARY_TIERS = ACHIEVEMENT_DIARIES.flatMap(({ id, tiers }) =>
  tiers.map((_, tier) => id * 10 + tier),
);
const COMBAT_TIERS = COMBAT_ACHIEVEMENT_TIERS.map(({ id }) => id);
const QUEST_IDS: ReadonlyArray<number> = QUESTS.map(({ id }) => id);
const QUEST_STATES = new Set<number>(Object.values(QuestState));

/**
 * Quests that got another id, with the one before it. Old plugins still send
 * that one. Daddy's Home went from a miniquest to a quest.
 */
const FORMER_QUEST_IDS = new Map([[17229, 21]]);

const diaryTierCounts = (tiers: Progress["achievementDiaryTiers"]) =>
  new Map(
    // The first one wins when the same tier is in there twice.
    Array.reverse(tiers)
      .filter(({ tierIndex }) => tierIndex >= 0 && tierIndex < 10)
      .map(({ areaId, tierIndex, completedCount }) => [
        areaId * 10 + tierIndex,
        completedCount,
      ]),
  );

const questStates = (quests: Progress["quests"]) => {
  const states = new Map(quests.map(({ id, state }) => [id, state]));
  for (const [id, former] of FORMER_QUEST_IDS) {
    const state = states.get(id) ?? states.get(former);
    if (state !== undefined) states.set(id, state);
  }
  return states;
};

const reportedQuest = (quests: Numbers) => (id: number) => {
  const former = FORMER_QUEST_IDS.get(id);
  const state =
    quests[id] ?? (former === undefined ? undefined : quests[former]);
  return state !== undefined && QUEST_STATES.has(state) ? state : undefined;
};

/**
 * What a report adds to what is saved. Progress in the game only goes up, so
 * something lower is old news, unless the player asked for a resync.
 */
export const changesIn = (
  saved: Progress,
  report: ProgressReport,
  resync: {
    /** Everything but the items. */
    readonly profile: boolean;
    /** Takes items off that aren't in the report. Only with a whole log. */
    readonly items: boolean;
  },
): Changes => {
  const mayLower = { mayLower: resync.profile };
  // Each bit is a task, so an older report has some of the bits.
  const varps = resync.profile
    ? report.combatAchievementVarps
    : Record.union(
        report.combatAchievementVarps,
        saved.combatAchievementVarps ?? {},
        (reported, known) => reported | known,
      );
  const tiers = report.combatAchievementTiers ?? {};
  const reportedTiers = diaryTierCounts(report.achievementDiaryTiers);
  return {
    diaryTiers: changesOf(
      DIARY_TIERS,
      (id) => reportedTiers.get(id),
      diaryTierCounts(saved.achievementDiaryTiers),
      mayLower,
    ),
    combatTiers: changesOf(
      COMBAT_TIERS,
      (id) => tiers[id],
      new Map(
        saved.combatAchievementTiers.map((tier) => [
          tier.id,
          tier.completedCount,
        ]),
      ),
      mayLower,
    ),
    combatVarps:
      Record.isEmptyReadonlyRecord(varps) ||
      Equal.equals(varps, saved.combatAchievementVarps)
        ? null
        : varps,
    items: changesOf(
      COLLECTION_LOG_ITEM_IDS,
      (id) =>
        Math.max(report.items[id] ?? 0, 0) || (resync.items ? 0 : undefined),
      new Map(saved.items.map(({ id, quantity }) => [id, quantity])),
      // A few items can be behind on what the loot of a player added.
      { mayLower: resync.items || isWholeLog(report.items) },
    ),
    quests: changesOf(
      QUEST_IDS,
      reportedQuest(report.quests),
      questStates(saved.quests),
      mayLower,
    ),
    skills: [
      ...changesOf(
        SKILLS,
        (name) => report.skills[name],
        new Map(saved.skills.map(({ name, xp }) => [name, xp])),
        mayLower,
      ),
      ...firstZeros(saved.skills, report.skills),
    ],
  };
};

/** All of it is 0 while the game is still loading. */
export const isLoading = (skills: Numbers) =>
  Object.keys(skills).length > 0 &&
  Object.values(skills).every((xp) => xp === 0);

const LOGGED_ITEMS = new Set(COLLECTION_LOG_ITEM_IDS);
/** Anything above it is a mistake. */
export const MAX_ADDED = 1000;

/**
 * What the loot of a player brings their items to. Loot says that an item
 * dropped, not that it was logged, so it only adds to what is in the log
 * already. Being wrong is then a count that the next whole log corrects.
 */
export const itemGoals = (
  owned: Progress["items"],
  added: Numbers,
  /** What the log itself says goes first. */
  items: Numbers,
): ReadonlyArray<Change> =>
  owned.flatMap(({ id, quantity }) => {
    const more = Math.min(Math.floor(added[id] ?? 0), MAX_ADDED);
    const cap = getCollectionLogQuantityCap(id);
    const canGrow = LOGGED_ITEMS.has(id) && quantity > 0 && cap > 1;
    return canGrow && more > 0 && items[id] === undefined
      ? [
          {
            id,
            from: quantity,
            to: Math.min(quantity + more, Math.max(quantity, cap)),
          },
        ]
      : [];
  });

/**
 * Nothing for a goal that another sync reached already. When a whole log took
 * the item down in the meantime, the loot is added to that.
 */
export const changesByLoot = (
  saved: Progress,
  goals: ReadonlyArray<Change>,
): ReadonlyArray<Change> => {
  const goalOf = new Map(goals.map((goal) => [goal.id, goal]));
  return saved.items.flatMap(({ id, quantity: from }) => {
    const goal = goalOf.get(id);
    if (goal === undefined) return [];
    const to = goal.to - Math.max(goal.from - from, 0);
    return from > 0 && to > from ? [{ id, from, to }] : [];
  });
};

const merge = <Id, A>(
  saved: ReadonlyArray<A>,
  idOf: (value: A) => Id,
  changes: ReadonlyArray<Change<Id>>,
  make: (id: Id, to: number) => A,
): ReadonlyArray<A> => {
  const merged = new Map(saved.map((value) => [idOf(value), value]));
  for (const { id, to } of changes) merged.set(id, make(id, to));
  return [...merged.values()];
};

export const withChanges = (saved: Progress, changes: Changes): Progress => ({
  achievementDiaryTiers: merge(
    saved.achievementDiaryTiers,
    ({ areaId, tierIndex }) => areaId * 10 + tierIndex,
    changes.diaryTiers,
    (id, completedCount) => ({
      areaId: Math.floor(id / 10),
      tierIndex: id % 10,
      completedCount,
    }),
  ),
  combatAchievementTiers: merge(
    saved.combatAchievementTiers,
    ({ id }) => id,
    changes.combatTiers,
    (id, completedCount) => ({ id, completedCount }),
  ),
  combatAchievementVarps: changes.combatVarps ?? saved.combatAchievementVarps,
  items: merge(
    saved.items,
    ({ id }) => id,
    changes.items,
    (id, quantity) => ({ id, quantity }),
  ).filter(({ quantity }) => quantity !== 0),
  quests: merge(
    saved.quests,
    ({ id }) => id,
    changes.quests,
    (id, state) => ({ id, state }),
  ),
  skills: merge(
    saved.skills,
    ({ name }) => name,
    changes.skills,
    (name, xp) => ({ name, xp }),
  ),
});

/**
 * Items we have that aren't in the log. Nothing without a whole log. That one
 * corrects a count that is too high by itself.
 */
export const itemDiscrepancies = (saved: Progress, items: Numbers) =>
  isWholeLog(items)
    ? {
        items: saved.items.flatMap(({ id, quantity: storedQuantity }) =>
          storedQuantity > 0 && (items[id] ?? 0) <= 0
            ? [{ itemId: id, realQuantity: 0, storedQuantity }]
            : [],
        ),
        inputItemCount: loggedIn(items),
        storedItemCount: saved.items.length,
      }
    : null;

/** A smallint has room for it. Real groups have 5 players at most. */
const MAX_GROUP_SIZE = 255;

/**
 * The size of a group, null for who can't be in one, or nothing to keep what is
 * saved. 0 is for who left their group.
 */
export const groupSizeOf = (
  accountType: number,
  reported: number | undefined,
): number | null | undefined => {
  if (reported === undefined) return undefined;
  if (!isGroupIronman(accountType)) return null;
  return reported >= 0 && reported <= MAX_GROUP_SIZE ? reported : undefined;
};
