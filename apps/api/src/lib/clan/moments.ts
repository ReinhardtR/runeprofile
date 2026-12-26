import {
  COLLECTION_LOG_ITEMS,
  NewItemObtainedEvent,
  PetObtainedEvent,
  ValuableDropEvent,
  getItemDropRates,
  isPet,
} from "@runeprofile/runescape";

import { getDropItemName } from "~/lib/activity-log/drop-item-name";

/** The event types a moment can come from. */
export const MOMENT_EVENT_TYPES = [
  "valuable_drop",
  "new_item_obtained",
  "pet_obtained",
] as const;

export type MomentEvent = {
  id: string;
  accountId: string;
  /** Milliseconds since the epoch. */
  at: number;
} & (ValuableDropEvent | NewItemObtainedEvent | PetObtainedEvent);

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
      /** Highest value first. */
      drops: { itemId: number; itemName: string | undefined; value: number }[];
      /** The best of them, for the picture. */
      itemId: number;
    }
  | {
      kind: "most_log_slots";
      value: number;
      /** The rarest of them, for the picture. */
      itemId: number;
      /** Rarest first. */
      itemIds: number[];
    }
);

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
      drops: richest
        .map((drop) => ({
          itemId: drop.data.itemId,
          itemName: getDropItemName(drop),
          value: drop.data.value,
        }))
        .sort((a, b) => b.value - a.value),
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
  if (collector) {
    const itemIds = collector
      .map(({ data }) => data.itemId)
      .sort((a, b) => getRarity(b) - getRarity(a));
    moments.push({
      kind: "most_log_slots",
      accountId: collector[0]!.accountId,
      value: collector.length,
      itemId: itemIds[0]!,
      itemIds,
    });
  }

  return moments;
}
