import type { CacheItem, Values } from "../cache/game-cache.ts";

interface Named {
  readonly id: number;
  readonly name: string | null;
}

export type Names = ReadonlyMap<number, string>;

/** Turns what a loot script of the game reports into a name. */
export interface Registry {
  readonly key: string;
  readonly label: string;
  readonly comment: string;
  readonly entries: Names;
}

/**
 * The game has 30,000 objects with a name, and nothing says which ones hold
 * loot. Add to this when a source has no name in an activity.
 */
const CONTAINER =
  /chest|locker|casket|sarcophagus|coffin|crate|urn|barrel|reward|stash|safe|cache/i;

/**
 * What is outside of any `<col=...>`. A bracket is never kept, so whatever the
 * game writes, no markup can end up on a page.
 */
export const stripTags = (name: string): string => {
  let text = "";
  let depth = 0;
  for (const char of name) {
    if (char === "<") depth++;
    else if (char === ">") depth = Math.max(0, depth - 1);
    else if (depth === 0) text += char;
  }
  return text.trim();
};

const isNamed = (name: unknown): name is string =>
  typeof name === "string" && name.length > 0 && name !== "null";

const collect = (all: Iterable<readonly [number, unknown]>): Names =>
  new Map(
    [...all]
      .flatMap(([id, name]) => {
        const text = isNamed(name) ? stripTags(name) : "";
        return text ? [[id, text] as const] : [];
      })
      .sort(([a], [b]) => a - b),
  );

const namesOf = (all: ReadonlyArray<Named>) =>
  collect(all.map(({ id, name }) => [id, name]));

/** The template of a note or placeholder. The real item has none. */
const isReal = (item: CacheItem) =>
  item.noteTemplate <= 0 && item.placeholderTemplate <= 0;

export const EVENTS_ENUM = 4976;

export const makeRegistries = (game: {
  readonly npcs: ReadonlyArray<Named>;
  readonly objects: ReadonlyArray<Named>;
  readonly items: ReadonlyArray<CacheItem>;
  readonly events: Values;
  /** Items we show although they can't be traded or worn. */
  readonly otherItems: ReadonlySet<number>;
}): ReadonlyArray<Registry> => [
  {
    key: "NPC_SOURCE_NAMES",
    label: "NPCs",
    comment: "Every named npc, the sources reported by loot script 7192.",
    entries: namesOf(game.npcs),
  },
  {
    key: "LOC_SOURCE_NAMES",
    label: "Locs (container-shaped names)",
    comment:
      "Objects that look like something loot comes out of, reported by loot script 7194.",
    entries: namesOf(
      game.objects.filter(({ name }) => isNamed(name) && CONTAINER.test(name)),
    ),
  },
  {
    key: "TRACKED_ITEM_NAMES",
    label: "Items (tradeable + wearable + hand-priced + collection log)",
    comment:
      "Every item RuneProfile can name: valuable drops, items opened as a loot source (script 7196), and collection log items.",
    entries: namesOf(
      game.items.filter(
        (item) =>
          isReal(item) &&
          (item.isTradeable ||
            item.wearpos1 >= 0 ||
            game.otherItems.has(item.id)),
      ),
    ),
  },
  {
    key: "LOOT_EVENT_NAMES",
    label: "Loot events",
    comment: `Event sources reported by loot script 7198, from enum ${EVENTS_ENUM}.`,
    entries: collect(game.events),
  },
];

/** The collection log's names come from the same cache, so they must agree. */
export const findDisagreements = (
  registries: ReadonlyArray<Registry>,
  logItems: Names,
): ReadonlyArray<string> => {
  const items = registries.find(({ key }) => key === "TRACKED_ITEM_NAMES");
  return [...logItems].flatMap(([id, name]) => {
    const found = items?.entries.get(id);
    if (found === undefined) return [`${id} (${name}) is missing`];
    return found === name
      ? []
      : [`${id} is "${found}" here but "${name}" in the collection log`];
  });
};
