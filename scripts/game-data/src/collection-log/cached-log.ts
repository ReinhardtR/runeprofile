import { Effect, Option } from "effect";

import { GameCache, type Values } from "../cache/game-cache.ts";
import { numberAt, numbersIn, textAt } from "../cache/values.ts";
import { SourceError } from "../platform/source-error.ts";

const TABS_ENUM = 2102;
const TAB_NAME = 682;
const TAB_PAGES = 683;
const PAGE_NAME = 689;
const PAGE_ITEMS = 690;

/**
 * The log shows some items as another one that only looks like it. Ours is the
 * one on the left, and the right one is what players have.
 */
const REAL_ITEMS: ReadonlyMap<number, number> = new Map([
  [12013, 29472], // Prospector helmet
  [12014, 29474], // Prospector jacket
  [12015, 29476], // Prospector legs
  [12016, 29478], // Prospector boots
  [25617, 10859], // Tea flask
  [25618, 10877], // Plain satchel
  [25619, 10878], // Green satchel
  [25620, 10879], // Red satchel
  [25621, 10880], // Black satchel
  [25622, 10881], // Gold satchel
  [25623, 10882], // Rune satchel
  [25624, 13273], // Unsired
  [25627, 12019], // Coal bag
  [25628, 12020], // Gem bag
  [25629, 24882], // Plank sack
  [25630, 12854], // Flamtaer bag
  [29992, 29990], // Alchemist's amulet
  [30805, 30803], // Dossier
]);
export const OUR_ITEMS: ReadonlyMap<number, number> = new Map(
  [...REAL_ITEMS].map(([ours, real]) => [real, ours]),
);

export interface CachedItem {
  readonly id: number;
  readonly name: string | undefined;
}

export interface CachedPage {
  readonly id: number;
  readonly name: string;
  readonly items: ReadonlyArray<CachedItem>;
}

export interface CachedTab {
  readonly id: number;
  readonly name: string;
  readonly pages: ReadonlyArray<CachedPage>;
}

const need = (what: string, id: number) =>
  Effect.fnUntraced(function* <A, E, R>(
    read: Effect.Effect<Option.Option<A>, E, R>,
  ) {
    const found = yield* read;
    if (Option.isSome(found)) return found.value;
    return yield* new SourceError({
      source: "Game cache",
      problem: `no ${what} ${id} for the collection log`,
    });
  });

const field = <A>(what: string, id: number, value: A | undefined) =>
  need(what, id)(Effect.succeed(Option.fromUndefinedOr(value)));

/** The collection log as the game has it, with our item ids. */
export const readCachedLog = Effect.fn("readCachedLog")(function* () {
  const cache = yield* GameCache;

  const readItem = Effect.fnUntraced(function* (inLog: number) {
    const real = REAL_ITEMS.get(inLog) ?? inLog;
    const item = yield* cache.item(real);
    const name = Option.getOrUndefined(item)?.name;
    return { id: OUR_ITEMS.get(real) ?? inLog, name: name || undefined };
  });

  const readPage = Effect.fnUntraced(function* (id: number) {
    const page: Values = yield* need("page", id)(cache.struct(id));
    const name = yield* field("page name", id, textAt(page, PAGE_NAME));
    const list = yield* field("item list", id, numberAt(page, PAGE_ITEMS));
    const items = yield* need("item enum", list)(cache.enum(list));
    return {
      id,
      name,
      items: yield* Effect.forEach(numbersIn(items), readItem),
    };
  });

  const readTab = Effect.fnUntraced(function* (id: number) {
    const tab: Values = yield* need("tab", id)(cache.struct(id));
    const name = yield* field("tab name", id, textAt(tab, TAB_NAME));
    const list = yield* field("page list", id, numberAt(tab, TAB_PAGES));
    const pages = yield* need("page enum", list)(cache.enum(list));
    return {
      id,
      name,
      pages: yield* Effect.forEach(numbersIn(pages), readPage),
    };
  });

  const tabs = yield* need("tabs enum", TABS_ENUM)(cache.enum(TABS_ENUM));
  return yield* Effect.forEach(numbersIn(tabs), readTab);
});
