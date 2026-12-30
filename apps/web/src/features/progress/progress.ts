import {
  ActivityEventType,
  COLLECTION_LOG_ITEMS,
  COLLECTION_LOG_ITEM_IDS,
  COLLECTION_LOG_TABS,
  QuestDifficulty,
  SKILLS,
  getAchievementDiaryAreaName,
  getAchievementDiaryTierName,
  getCombatAchievementTierName,
  getItemDropRates,
  getKcBossName,
  getLevelFromXP,
  getQuestById,
} from "@runeprofile/runescape";

import type { ProfileProgress } from "~/core/api";
import { DayRange, formatAmount, plural } from "~/features/progress/format";

type Gain = [day: number, amount: number];

/** A number that goes up over time: XP, kills or collection log slots. */
export type Series = {
  id: string;
  label: string;
  kind: "xp" | "kills" | "log";
  /** What it is now. */
  total: number;
  /** Oldest first. */
  gains: Gain[];
  /** What showed up in the total but was there before we saw it. */
  backlog?: Gain[];
  /** The first day with known gains. Null when nothing is known yet. */
  since: number | null;
  /** The most it can be. */
  max?: number;
};

export type NewSlot = {
  itemId: number;
  day: number;
  name: string;
  page: string;
  oneIn?: number;
};

export type LogPage = {
  name: string;
  /** Its rarest item. */
  itemId: number;
  total: number;
  missing: number[];
  /** The day of the last item, when nothing is missing. */
  finished?: { day: number; isOld: boolean };
};

export type EventIcon =
  | { type: "skill"; name: string }
  | { type: "boss"; name: string }
  | { type: "item"; itemId: number }
  | { type: "combat-achievements"; tierId: number }
  | { type: "quest" | "diary" | "maxed" };

export type ProgressEvent = {
  key: string;
  day: number;
  text: string;
  icon: EventIcon;
  /** The bigger, the more it matters. */
  weight: number;
  /** Where on the page it belongs. */
  group: "milestone" | "drop" | "kills";
  /** The skill or boss it is about, and the level, XP or kill count reached. */
  about?: { id: string; reached: number };
  isLevel?: boolean;
  /** What it is worth in gp. */
  value?: number;
  itemId?: number;
};

export type Progress = ReturnType<typeof toProgress>;

/** Ids of the lines for everything together. No skill or boss is called this. */
export const ALL = "all";

export function toProgress(data: ProfileProgress) {
  const { trackedSince } = data;
  // The first totals are all we know of that day, so gains start on the next.
  const since = trackedSince === null ? null : trackedSince + 1;

  const skills = data.skills.map(({ name, total, gains }): Series => ({
    id: name,
    label: name,
    kind: "xp",
    total,
    gains,
    since,
  }));
  const bosses = data.bosses.map(({ name, total, gains }): Series => ({
    id: name,
    label: getKcBossName(name),
    kind: "kills",
    total,
    gains,
    since,
  }));
  const log = toLog(data.collectionLog);
  const events = toEvents(data.events);

  return {
    today: data.today,
    trackedSince,
    /** The oldest thing we know. */
    firstDay: Math.min(
      trackedSince ?? data.today,
      log.all.since ?? data.today,
      events.at(-1)?.day ?? data.today,
    ),
    skills,
    bosses,
    // One we have no XP for is still level 1.
    totalLevel:
      SKILLS.length -
      skills.length +
      skills.reduce((sum, { total }) => sum + getLevelFromXP(total), 0),
    xp: addUp(skills, { label: "All skills", kind: "xp", since }),
    kills: addUp(bosses, { label: "All bosses", kind: "kills", since }),
    log,
    events,
  };
}

function addUp(
  series: Series[],
  { label, kind, since }: Pick<Series, "label" | "kind" | "since">,
): Series {
  const byDay = new Map<number, number>();
  for (const { gains } of series) {
    for (const [day, amount] of gains) {
      byDay.set(day, (byDay.get(day) ?? 0) + amount);
    }
  }
  return {
    id: ALL,
    label,
    kind,
    total: series.reduce((sum, { total }) => sum + total, 0),
    gains: [...byDay].sort(([a], [b]) => a - b),
    since,
  };
}

/* ---------- reading a series ---------- */

const sum = (gains: Gain[], { from, to }: DayRange) =>
  gains.reduce(
    (total, [day, amount]) =>
      day >= from && day <= to ? total + amount : total,
    0,
  );

export const getGain = (series: Series, range: DayRange) =>
  sum(series.gains, range);

export const getBacklog = (series: Series, range: DayRange) =>
  sum(series.backlog ?? [], range);

/** What the total was at the end of a day. */
export function getTotalAt(series: Series, day: number) {
  const later = { from: day + 1, to: Infinity };
  return series.total - getGain(series, later) - getBacklog(series, later);
}

/** False when a range ends before we knew anything. */
export const isKnown = (series: Series, range: DayRange) =>
  series.since !== null && range.to >= series.since;

export const getLevels = (skill: Series, { from, to }: DayRange) => ({
  before: getLevelFromXP(getTotalAt(skill, from - 1)),
  after: getLevelFromXP(getTotalAt(skill, to)),
});

export function getSummary(series: Series, range: DayRange) {
  const from = Math.max(range.from, series.since ?? range.from);
  const gains = series.gains.filter(([day]) => day >= from && day <= range.to);
  const days = Math.max(1, range.to - from + 1);
  const gain = gains.reduce((total, [, amount]) => total + amount, 0);
  return {
    total: getTotalAt(series, range.to),
    gain,
    days,
    perDay: gain / days,
    activeDays: gains.length,
    best: gains.reduce<Gain | undefined>(
      (best, next) => (best && best[1] >= next[1] ? best : next),
      undefined,
    ),
  };
}

/** The series with gains in a range, most first. */
export const getTop = (series: Series[], range: DayRange) =>
  series
    .map((series) => ({ series, gain: getGain(series, range) }))
    .filter(({ gain }) => gain > 0)
    .sort((a, b) => b.gain - a.gain);

export const isWithin = ({ day }: { day: number }, { from, to }: DayRange) =>
  day >= from && day <= to;

/** Longer than this without gains is worth telling. */
const LONG_AGO = 14;

/**
 * XP and kills count on the day they reach us. After a long time without any,
 * the first can be from the whole time in between. Returns the day of that and the
 * last one before it, for the longest time.
 */
export function findLateGain(
  { xp, trackedSince }: Pick<Progress, "xp" | "trackedSince">,
  range: DayRange,
) {
  if (trackedSince === null) return undefined;
  let before = trackedSince;
  let late: { day: number; before: number } | undefined;
  for (const [day] of xp.gains) {
    const longest = late ? late.day - late.before : LONG_AGO - 1;
    if (isWithin({ day }, range) && day - before > longest) {
      late = { day, before };
    }
    before = day;
  }
  return late;
}

/* ---------- collection log ---------- */

const TAB_ITEMS = COLLECTION_LOG_TABS.map((tab) => ({
  name: tab.name as string,
  items: new Set(tab.pages.flatMap((page) => page.items)),
}));

export const LOG_SECTIONS = TAB_ITEMS.map((tab) => tab.name);

/** The first page an item is on. */
const PAGE_NAMES = new Map(
  COLLECTION_LOG_TABS.flatMap((tab) => tab.pages)
    .flatMap((page) => page.items.map((id) => [id, page.name] as const))
    .reverse(),
);

/** At its best source. Nothing for what is always given. */
export function getItemRarity(itemId: number) {
  const sources = getItemDropRates(itemId)?.sources ?? [];
  const oneIn = Math.min(
    ...sources.map((source) => source.oneIn / (source.rolls ?? 1)),
  );
  return Number.isFinite(oneIn) && oneIn > 1 ? Math.round(oneIn) : undefined;
}

function toLog(days: ProfileProgress["collectionLog"]) {
  const loggedOn = new Map(
    days.flatMap(({ day, isOld, itemIds }) =>
      itemIds
        .filter((id) => PAGE_NAMES.has(id))
        .map((id) => [id, { day, isOld }] as const),
    ),
  );
  const logged = [...loggedOn].sort(([, a], [, b]) => a.day - b.day);
  const since = logged[0]?.[1].day ?? null;

  const toSeries = (
    id: string,
    label: string,
    items: Set<number> | null,
    max: number,
  ): Series => {
    const own = logged.filter(([id]) => items === null || items.has(id));
    const count = (isOld: boolean) => {
      const byDay = new Map<number, number>();
      for (const [, item] of own) {
        if (item.isOld !== isOld) continue;
        byDay.set(item.day, (byDay.get(item.day) ?? 0) + 1);
      }
      return [...byDay];
    };
    return {
      id,
      label,
      kind: "log",
      total: own.length,
      gains: count(false),
      backlog: count(true),
      since,
      max,
    };
  };

  const newSlots = logged
    .filter(([, { isOld }]) => !isOld)
    .map(([itemId, { day }]): NewSlot => ({
      itemId,
      day,
      name: COLLECTION_LOG_ITEMS[itemId] ?? "Unknown item",
      page: PAGE_NAMES.get(itemId)!,
      oneIn: getItemRarity(itemId),
    }))
    .reverse();

  return {
    all: toSeries(ALL, "Collection log", null, COLLECTION_LOG_ITEM_IDS.length),
    sections: TAB_ITEMS.map(({ name, items }) =>
      toSeries(name, name, items, items.size),
    ),
    newSlots,
    pages: COLLECTION_LOG_TABS.flatMap((tab) => tab.pages).map((page) =>
      toLogPage(page, loggedOn),
    ),
  };
}

function toLogPage(
  page: { name: string; items: number[] },
  loggedOn: Map<number, { day: number; isOld: boolean }>,
): LogPage {
  const items = [...new Set(page.items)];
  const missing = items.filter((id) => !loggedOn.has(id));
  const rarity = (id: number) => getItemRarity(id) ?? 0;
  return {
    name: page.name,
    itemId: items.reduce((best, id) => (rarity(id) > rarity(best) ? id : best)),
    total: items.length,
    missing,
    finished:
      missing.length > 0
        ? undefined
        : items
            .map((id) => loggedOn.get(id)!)
            .reduce((last, next) => (next.day > last.day ? next : last)),
  };
}

export const isInSection = (slot: NewSlot, section: string) =>
  section === ALL ||
  !!TAB_ITEMS.find((tab) => tab.name === section)?.items.has(slot.itemId);

/* ---------- events ---------- */

/** Newest first, like they come in. */
function toEvents(events: ProfileProgress["events"]): ProgressEvent[] {
  const result: ProgressEvent[] = [];
  const drops = new Map<string, ProgressEvent>();
  events.forEach((event, index) => {
    const next = { ...toEvent(event), key: `${index}`, day: event.day };
    if (next.itemId === undefined) return void result.push(next);

    // A pet can also be a valuable drop. That is one thing, not two.
    const key = `${next.day} ${next.itemId}`;
    const same = drops.get(key);
    if (same && (same.value === undefined) !== (next.value === undefined)) {
      const pet = same.value === undefined ? same : next;
      Object.assign(same, pet, {
        key: same.key,
        value: same.value ?? next.value,
      });
      return;
    }
    drops.set(key, next);
    result.push(next);
  });
  return result;
}

function toEvent(
  event: ProfileProgress["events"][number],
): Omit<ProgressEvent, "key" | "day"> {
  switch (event.type) {
    case ActivityEventType.LEVEL_UP: {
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
    case ActivityEventType.XP_MILESTONE: {
      const { name, xp } = event.data;
      return {
        text: `${formatAmount(xp)} ${name} XP`,
        icon: { type: "skill", name },
        weight: xp >= 50_000_000 ? 70 : 30,
        group: "milestone",
        about: { id: name, reached: xp },
      };
    }
    case ActivityEventType.MAXED:
      return {
        text: "Maxed all skills",
        icon: { type: "maxed" },
        weight: 110,
        group: "milestone",
      };
    case ActivityEventType.QUEST_COMPLETED: {
      const quest = getQuestById(event.data.questId);
      const isHard =
        quest?.difficulty === QuestDifficulty.MASTER ||
        quest?.difficulty === QuestDifficulty.GRANDMASTER;
      return {
        text: quest?.name ?? "A quest",
        icon: { type: "quest" },
        weight: isHard ? 35 : 8,
        group: "milestone",
      };
    }
    case ActivityEventType.ACHIEVEMENT_DIARY_TIER_COMPLETED: {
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
    case ActivityEventType.COMBAT_ACHIEVEMENT_TIER_REACHED: {
      const { tierId } = event.data;
      return {
        text: `${getCombatAchievementTierName(tierId) ?? "New"} combat achievements`,
        icon: { type: "combat-achievements", tierId },
        weight: 60,
        group: "milestone",
      };
    }
    case ActivityEventType.KC_MILESTONE: {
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
    case ActivityEventType.PET_OBTAINED: {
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
    case ActivityEventType.VALUABLE_DROP: {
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
  }
}

/* ---------- periods ---------- */

/** A year is 52 whole weeks, as the graph then has a bar for each. */
export const PERIODS = {
  week: { label: "7 days", days: 7 },
  month: { label: "30 days", days: 30 },
  year: { label: "Year", days: 364 },
  all: { label: "All time", days: null },
} as const;
export type PeriodKind = keyof typeof PERIODS;

/** How many periods back a day is. */
export const getStepsBack = (
  { today }: Progress,
  kind: PeriodKind,
  day: number,
) => Math.floor((today - day) / (PERIODS[kind].days ?? Infinity));

/** `stepsBack` periods before the one that ends today. */
export function getPeriod(
  { today, firstDay }: Progress,
  kind: PeriodKind,
  stepsBack: number,
): DayRange {
  const { days } = PERIODS[kind];
  if (days === null) return { from: firstDay, to: today };
  const to = today - days * stepsBack;
  return { from: to - days + 1, to };
}
