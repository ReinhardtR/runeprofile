import {
  COLLECTION_LOG_ITEMS,
  LevelUpEvent,
  NewItemObtainedEvent,
  PetObtainedEvent,
  ValuableDropEvent,
  XpMilestoneEvent,
  getItemDropRates,
  isPet,
} from "@runeprofile/runescape";

import { getDropItemName } from "~/lib/activity-log/drop-item-name";

/** The event types a moment can come from. */
export const MOMENT_EVENT_TYPES = [
  "valuable_drop",
  "new_item_obtained",
  "pet_obtained",
  "xp_milestone",
  "level_up",
] as const;

export type MomentEvent = {
  id: string;
  accountId: string;
  /** Milliseconds since the epoch. */
  at: number;
} & (
  | ValuableDropEvent
  | NewItemObtainedEvent
  | PetObtainedEvent
  | XpMilestoneEvent
  | LevelUpEvent
);

type EventOf<T extends MomentEvent["type"]> = Extract<MomentEvent, { type: T }>;

export type Moment = { accountId: string } & (
  | {
      kind: "biggest_drop" | "rarest_drop";
      /** gp, or the "x" in 1/x. */
      value: number;
      itemId: number;
      itemName: string | undefined;
    }
  | { kind: "new_pet"; itemId: number; itemName: string | undefined }
  | {
      kind: "most_money";
      /** Total gp. */
      value: number;
      dropCount: number;
      /** The best of them, for the picture. */
      itemId: number;
    }
  | {
      kind: "most_log_slots";
      value: number;
      /** The rarest of them, for the picture. */
      itemId: number;
    }
  | {
      kind: "xp_milestone" | "level_up";
      /** XP or level. */
      value: number;
      skill: string;
    }
);

export const MAX_MOMENTS = 6;
/** Anything more common isn't worth calling rare. */
const MIN_RARITY = 100;

/** Kills per drop at the item's easiest source, or 0 when that isn't known. */
function getRarity(itemId: number) {
  const rates = (getItemDropRates(itemId)?.sources ?? [])
    .filter((source) => !source.perUnique)
    .map((source) => source.oneIn);
  return rates.length > 0 ? Math.min(...rates) : 0;
}

function top<T>(list: T[], score: (item: T) => number): T | undefined {
  return list.reduce<T | undefined>(
    (best, item) =>
      best === undefined || score(item) > score(best) ? item : best,
    undefined,
  );
}

function byAccount<T extends MomentEvent>(events: T[]): T[][] {
  const groups = new Map<string, T[]>();
  for (const event of events) {
    const group = groups.get(event.accountId);
    if (group) group.push(event);
    else groups.set(event.accountId, [event]);
  }
  return [...groups.values()];
}

/**
 * The winners among these events, most interesting first. One player can win
 * more than once. On a tie the first event wins, so pass the newest first.
 */
export function pickMoments(events: MomentEvent[]): Moment[] {
  const ofType = <T extends MomentEvent["type"]>(type: T) =>
    events.filter((event): event is EventOf<T> => event.type === type);

  const drops = ofType("valuable_drop");
  const slots = ofType("new_item_obtained");
  const moments: Moment[] = [];

  const biggest = top(drops, (drop) => drop.data.value);
  if (biggest) {
    moments.push({
      kind: "biggest_drop",
      accountId: biggest.accountId,
      value: biggest.data.value,
      itemId: biggest.data.itemId,
      itemName: getDropItemName(biggest),
    });
  }

  const rarest = top(
    [...slots, ...drops].filter(
      ({ data }) => !isPet(data.itemId) && getRarity(data.itemId) >= MIN_RARITY,
    ),
    ({ data }) => getRarity(data.itemId),
  );
  if (rarest) {
    const { itemId } = rarest.data;
    moments.push({
      kind: "rarest_drop",
      accountId: rarest.accountId,
      value: Math.round(getRarity(itemId)),
      itemId,
      itemName: COLLECTION_LOG_ITEMS[itemId],
    });
  }

  const sumValue = (list: typeof drops) =>
    list.reduce((sum, drop) => sum + drop.data.value, 0);
  const richest = top(byAccount(drops), sumValue);
  const richestDrop = richest && top(richest, (drop) => drop.data.value);
  if (richest && richestDrop) {
    moments.push({
      kind: "most_money",
      accountId: richestDrop.accountId,
      value: sumValue(richest),
      dropCount: richest.length,
      itemId: richestDrop.data.itemId,
    });
  }

  // Not every first pet has a pet event of its own, so its log slot counts too.
  const pet = [
    ...ofType("pet_obtained").filter(({ data }) => data.count === 1),
    ...slots.filter(({ data }) => isPet(data.itemId)),
  ].sort((a, b) => b.at - a.at)[0];
  if (pet) {
    moments.push({
      kind: "new_pet",
      accountId: pet.accountId,
      itemId: pet.data.itemId,
      itemName: COLLECTION_LOG_ITEMS[pet.data.itemId],
    });
  }

  const collector = top(byAccount(slots), (list) => list.length);
  const collectorItem =
    collector && top(collector, ({ data }) => getRarity(data.itemId));
  if (collector && collectorItem) {
    moments.push({
      kind: "most_log_slots",
      accountId: collectorItem.accountId,
      value: collector.length,
      itemId: collectorItem.data.itemId,
    });
  }

  const xp = top(ofType("xp_milestone"), ({ data }) => data.xp);
  if (xp) {
    moments.push({
      kind: "xp_milestone",
      accountId: xp.accountId,
      value: xp.data.xp,
      skill: xp.data.name,
    });
  }

  const level = top(ofType("level_up"), ({ data }) => data.level);
  if (level) {
    moments.push({
      kind: "level_up",
      accountId: level.accountId,
      value: level.data.level,
      skill: level.data.name,
    });
  }

  return moments.slice(0, MAX_MOMENTS);
}
