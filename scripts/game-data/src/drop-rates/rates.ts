import type {
  DropSource,
  ItemDropRates,
} from "@runeprofile/runescape/drop-luck";

import {
  IGNORED_VARIANTS,
  RATE_ONLY_ITEMS,
  RATE_ONLY_KILL_COUNTS,
  SINGLE_ROLL_ITEMS,
  SOURCE_RULES,
} from "./drop-sources.ts";
import type { WikiDrop } from "./wiki.ts";

/** Sources shown per item. Ones with a kill count are always kept. */
const MAX_SOURCES = 4;

export type Rates = Readonly<Record<number, ItemDropRates>>;

interface Rarity {
  readonly chance: number;
  readonly outOf: number;
}

interface KnownDrop extends WikiDrop {
  readonly rate: Rarity;
}

export const parseRarity = (rarity: string): Rarity | undefined => {
  if (rarity === "Always") return { chance: 1, outOf: 1 };
  const match = /^~?([\d,.]+)\/([\d,.]+)$/.exec(rarity.trim());
  if (!match) return undefined;
  const [count = 0, outOf = 0] = match
    .slice(1)
    .map((part) => Number(part.replaceAll(",", "")));
  const chance = count / outOf;
  return chance > 0 && chance <= 1 ? { chance, outOf } : undefined;
};

const roundRate = (oneIn: number) => Number(oneIn.toFixed(oneIn < 100 ? 2 : 1));

/** The wiki, the log and the hiscores write the same name differently. */
const normalize = (name: string) =>
  name.toLowerCase().replace(/[^a-z0-9]/g, "");

type KillCountOf = (source: string) => string | undefined;

/** What one source gives, over all its variants. */
const resolveSource = (
  key: string,
  drops: ReadonlyArray<WikiDrop>,
  allowLuck: boolean,
  killCountOf: KillCountOf,
): DropSource | undefined => {
  const rule = SOURCE_RULES[key];
  const known = drops.flatMap((drop): ReadonlyArray<KnownDrop> => {
    const rate = parseRarity(drop.rarity);
    // "Always" from a raid means "once some condition is met".
    const isConditional = rule?.perUniqueOutOf && drop.rarity === "Always";
    return rate && !isConditional ? [{ ...drop, rate }] : [];
  });

  const rollsOf = (drop: WikiDrop) =>
    SINGLE_ROLL_ITEMS.has(drop.item) ? 1 : (rule?.rolls ?? drop.rolls);
  const rates = [...Map.groupBy(known, ({ variant }) => variant).values()]
    .flatMap(([first, ...others]) => {
      if (!first) return [];
      const rolls = rollsOf(first);
      if (others.length === 0) return [{ chance: first.rate.chance, rolls }];
      // The same item on several of the source's tables: any of them counts.
      const none = [first, ...others].reduce(
        (product, drop) =>
          product * (1 - drop.rate.chance) ** (rollsOf(drop) / rolls),
        1,
      );
      return [{ chance: 1 - none, rolls }];
    })
    .sort((a, b) => b.chance * b.rolls - a.chance * a.rolls);
  const best = rates[0];
  const worst = rates.at(-1);
  if (!best || !worst) return undefined;

  const oneIn = roundRate(1 / best.chance);
  const oneInMax = roundRate(best.rolls / (worst.chance * worst.rolls));
  const perUnique = known.some(({ rate }) =>
    rule?.perUniqueOutOf?.includes(rate.outOf),
  );
  const killCount = killCountOf(key);
  const isCountable =
    allowLuck &&
    killCount !== undefined &&
    !RATE_ONLY_KILL_COUNTS.has(killCount) &&
    oneIn > 1 &&
    oneIn === oneInMax &&
    !perUnique &&
    // A stack adds more than one to the log, and a second rate applies in some
    // situation we can't see.
    drops.every((drop) => drop.quantity === "1" && !drop.hasAltRarity);

  return {
    name: rule?.name ?? key,
    oneIn,
    ...(oneInMax !== oneIn && { oneInMax }),
    ...(best.rolls !== 1 && { rolls: best.rolls }),
    ...(perUnique && { perUnique }),
    ...(isCountable && { killCount }),
  };
};

const byCountedThenRate = (a: DropSource, b: DropSource) =>
  Number(!!b.killCount) - Number(!!a.killCount) ||
  a.oneIn / (a.rolls ?? 1) - b.oneIn / (b.rolls ?? 1) ||
  (a.name < b.name ? -1 : 1);

const resolveItem = (
  drops: ReadonlyArray<WikiDrop>,
  allowLuck: boolean,
  killCountOf: KillCountOf,
): ItemDropRates | undefined => {
  const bySource = Map.groupBy(
    drops.filter(({ variant }) => !IGNORED_VARIANTS.has(variant ?? "")),
    ({ source, variant }) => {
      const key = `${source}#${variant}`;
      return SOURCE_RULES[key] ? key : source;
    },
  );
  const resolved = [...bySource].map(([key, drops]) =>
    resolveSource(key, drops, allowLuck, killCountOf),
  );
  const known = resolved
    .filter((source) => source !== undefined)
    .sort(byCountedThenRate)
    // A boss and its reward chest can both list the item, under one name.
    .filter(
      ({ name }, index, all) =>
        all.findIndex((other) => other.name === name) === index,
    );
  const sources = known.filter(
    (source, index) => index < MAX_SOURCES || source.killCount,
  );
  if (sources.length === 0) return undefined;
  const hidden = resolved.filter((source) => source === undefined).length;
  const more = known.length + hidden - sources.length;
  return more > 0 ? { sources, more } : { sources };
};

/** Where every item drops, and the kill counts that no drop belongs to. */
export const resolveRates = (
  items: ReadonlyArray<{ readonly id: number; readonly name: string }>,
  hiscoreNames: ReadonlyArray<string>,
  drops: ReadonlyArray<WikiDrop>,
): { readonly rates: Rates; readonly unmatched: ReadonlyArray<string> } => {
  const hiscores = new Map(hiscoreNames.map((name) => [normalize(name), name]));
  const matched = new Set<string>();
  const killCountOf = (source: string) => {
    const killCount =
      SOURCE_RULES[source]?.killCount ??
      hiscores.get(normalize(source.split("#")[0] ?? ""));
    if (killCount) matched.add(killCount);
    return killCount;
  };

  const byItem = Map.groupBy(drops, ({ item }) => normalize(item));
  const rates: Record<number, ItemDropRates> = {};
  for (const [name, sameName] of Map.groupBy(items, ({ name }) => name)) {
    // Several log items with one name: the wiki doesn't say which one it means.
    const allowLuck = sameName.length === 1 && !RATE_ONLY_ITEMS.has(name);
    const resolved = resolveItem(
      byItem.get(normalize(name)) ?? [],
      allowLuck,
      killCountOf,
    );
    if (resolved) for (const { id } of sameName) rates[id] = resolved;
  }

  return {
    rates,
    unmatched: [...hiscores.values()].filter(
      (name) =>
        !matched.has(name) &&
        !RATE_ONLY_KILL_COUNTS.has(name) &&
        name !== "Clue Scrolls (all)",
    ),
  };
};
