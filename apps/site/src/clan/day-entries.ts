import type { ClanActivity } from "@runeprofile/contract/site/clans";

import { itemName } from "../activities/activity-picture.ts";
import { thing } from "../activities/phrases.ts";
import { type Story, storyOf } from "../activities/stories.ts";
import { formatAmount, withCommas } from "../format/numbers.ts";
import { FEED_FILTERS } from "./feed-filters.ts";

export interface DayEntry {
  readonly activity: ClanActivity;
  readonly story: Story;
}

/** Things of the same kind stand together, in this order. */
const KIND_ORDER: ReadonlyArray<ClanActivity["type"]> = Object.values(
  FEED_FILTERS,
).flatMap(({ types }) => types);

/** Leaves out a legacy type that isn't shown anywhere. */
export const isShown = ({ type }: ClanActivity) => KIND_ORDER.includes(type);

const slotStory = (itemId: number, value: number | undefined): Story => {
  const name = itemName(itemId);
  return {
    sentence: [
      "Obtained ",
      thing(name),
      ...(value ? [" worth ", thing(`${withCommas(value)}\u00a0gp`)] : []),
    ],
    wikiPage: name,
    ...(value && { label: formatAmount(value) }),
  };
};

/**
 * What a player did on a day. One drop can be a log slot, a pet and a big drop
 * at once, and is shown as one thing: a first pet as the pet, anything else as
 * the log slot with its value.
 */
export const dayEntries = (
  activities: ReadonlyArray<ClanActivity>,
): ReadonlyArray<DayEntry> => {
  const pets = new Set(
    activities.flatMap((activity) =>
      activity.type === "pet_obtained" ? [activity.data.itemId] : [],
    ),
  );
  const slotValues = new Map<string, number>();
  const mergedDrops = new Set<string>();
  for (const slot of activities) {
    if (slot.type !== "new_item_obtained") continue;
    // They are newest first, and an item's first drop is what filled its slot.
    const drop = activities
      .filter((activity) => activity.type === "valuable_drop")
      .findLast(({ data }) => data.itemId === slot.data.itemId);
    if (!drop) continue;
    slotValues.set(slot.id, drop.data.value);
    mergedDrops.add(drop.id);
  }

  return activities
    .filter(
      (activity) =>
        !mergedDrops.has(activity.id) &&
        !(
          activity.type === "new_item_obtained" &&
          pets.has(activity.data.itemId)
        ),
    )
    .toSorted((a, b) => KIND_ORDER.indexOf(a.type) - KIND_ORDER.indexOf(b.type))
    .flatMap((activity) => {
      const story =
        activity.type === "new_item_obtained"
          ? slotStory(activity.data.itemId, slotValues.get(activity.id))
          : storyOf(activity);
      return story ? [{ activity, story }] : [];
    });
};
