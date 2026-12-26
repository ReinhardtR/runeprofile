import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  COLLECTION_LOG_ITEMS,
  COLLECTION_LOG_ITEM_IDS,
  COLLECTION_LOG_TABS,
  DROP_RATES,
  type DropSource,
  type ItemDropRates,
  getHiscoreKillCounts,
} from "@runeprofile/runescape";

import {
  IGNORED_VARIANTS,
  RATE_ONLY_ITEMS,
  RATE_ONLY_KILL_COUNTS,
  SINGLE_ROLL_ITEMS,
  SOURCE_RULES,
} from "./lib/drop-sources";
import { type WikiDrop, fetchWikiDrops } from "./lib/osrs-wiki";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DROP_RATES_PATH = path.resolve(
  __dirname,
  "../../packages/runescape/src/drop-rates.ts",
);
const SUMMARY_PATH = path.join("/tmp", "drop-rates-changes-summary.txt");

/** Sources shown per item. Ones with a kill count are always kept. */
const MAX_SOURCES = 4;
/** Fewer items than this share of last time means the wiki gave us bad data. */
const MIN_COVERAGE = 0.95;

const writeMode = process.argv.includes("--write");

const HISCORE_NAMES = new Map(
  COLLECTION_LOG_TABS.flatMap((tab) => tab.pages)
    .flatMap(getHiscoreKillCounts)
    .map(([name]) => [normalize(name), name]),
);

const matchedKillCounts = new Set<string>();

checkDropRates().catch((error) => {
  console.error("Error:", error);
  process.exitCode = 1;
});

async function checkDropRates() {
  const idsByName = new Map<string, number[]>();
  for (const id of COLLECTION_LOG_ITEM_IDS) {
    const name = COLLECTION_LOG_ITEMS[id];
    idsByName.set(name, [...(idsByName.get(name) ?? []), id]);
  }

  const dropsByItem = new Map<string, WikiDrop[]>();
  for (const drop of await fetchWikiDrops([...idsByName.keys()])) {
    const key = normalize(drop.item);
    dropsByItem.set(key, [...(dropsByItem.get(key) ?? []), drop]);
  }

  const next: Record<number, ItemDropRates> = {};
  for (const [name, ids] of idsByName) {
    // Several log items with one name: the wiki doesn't say which one it means.
    const allowLuck = ids.length === 1 && !RATE_ONLY_ITEMS.has(name);
    const rates = resolveItem(
      dropsByItem.get(normalize(name)) ?? [],
      allowLuck,
    );
    if (rates) for (const id of ids) next[id] = rates;
  }

  const before = Object.keys(DROP_RATES).length;
  const after = Object.keys(next).length;
  console.log(`Items with a drop rate: ${after} (was ${before})`);
  if (after < before * MIN_COVERAGE) {
    throw new Error(`Only ${after} items have a rate, was ${before}`);
  }

  const unmatched = findUnmatchedKillCounts();
  if (unmatched.length > 0) {
    console.log(`Kill counts without any drop: ${unmatched.join(", ")}`);
  }

  const changes = COLLECTION_LOG_ITEM_IDS.filter(
    (id) => JSON.stringify(DROP_RATES[id]) !== JSON.stringify(next[id]),
  ).map(
    (id) =>
      `${COLLECTION_LOG_ITEMS[id]}: ${describe(DROP_RATES[id])} → ${describe(next[id])}`,
  );
  console.log(`${changes.length} change(s)`);
  for (const change of changes.slice(0, 40)) console.log(`  ${change}`);
  if (changes.length === 0 || !writeMode) return;

  writeFileSync(DROP_RATES_PATH, render(next), "utf-8");
  writeFileSync(SUMMARY_PATH, buildSummary(changes, unmatched), "utf-8");
}

function resolveItem(
  drops: WikiDrop[],
  allowLuck: boolean,
): ItemDropRates | undefined {
  const groups = new Map<string, WikiDrop[]>();
  for (const drop of drops) {
    if (drop.variant && IGNORED_VARIANTS.has(drop.variant)) continue;
    const variantKey = `${drop.source}#${drop.variant}`;
    const key = SOURCE_RULES[variantKey] ? variantKey : drop.source;
    groups.set(key, [...(groups.get(key) ?? []), drop]);
  }

  const resolved = [...groups].map(([key, rows]) =>
    resolveSource(key, rows, allowLuck),
  );
  const known = resolved
    .filter((source) => source !== null)
    .sort(
      (a, b) =>
        Number(!!b.killCount) - Number(!!a.killCount) ||
        a.oneIn / (a.rolls ?? 1) - b.oneIn / (b.rolls ?? 1) ||
        (a.name < b.name ? -1 : 1),
    )
    // A boss and its reward chest can both list the item, under one name.
    .filter(
      (source, index, all) =>
        all.findIndex((other) => other.name === source.name) === index,
    );
  const sources = known.filter(
    (source, index) => index < MAX_SOURCES || source.killCount,
  );
  if (sources.length === 0) return undefined;
  const hidden = resolved.filter((source) => source === null).length;
  const more = known.length + hidden - sources.length;
  return more > 0 ? { sources, more } : { sources };
}

function resolveSource(
  key: string,
  rows: WikiDrop[],
  allowLuck: boolean,
): DropSource | null {
  const rule = SOURCE_RULES[key];

  const rowsByVariant = new Map<string | undefined, WikiDrop[]>();
  for (const row of rows) {
    // "Always" from a raid means "once some condition is met".
    if (parseRarity(row.rarity) === null) continue;
    if (rule?.perUniqueOutOf && row.rarity === "Always") continue;
    rowsByVariant.set(row.variant, [
      ...(rowsByVariant.get(row.variant) ?? []),
      row,
    ]);
  }
  if (rowsByVariant.size === 0) return null;

  const rates = [...rowsByVariant.values()].map((variantRows) => {
    const rollsOf = (row: WikiDrop) =>
      SINGLE_ROLL_ITEMS.has(row.item) ? 1 : (rule?.rolls ?? row.rolls);
    const rolls = rollsOf(variantRows[0]);
    if (variantRows.length === 1) {
      return { chance: parseRarity(variantRows[0].rarity)!.chance, rolls };
    }
    // The same item on several of the source's tables: any of them counts.
    const none = variantRows.reduce(
      (product, row) =>
        product *
        (1 - parseRarity(row.rarity)!.chance) ** (rollsOf(row) / rolls),
      1,
    );
    return { chance: 1 - none, rolls };
  });

  rates.sort((a, b) => b.chance * b.rolls - a.chance * a.rolls);
  const best = rates[0];
  const worst = rates[rates.length - 1];
  const oneIn = roundRate(1 / best.chance);
  const oneInMax = roundRate(best.rolls / (worst.chance * worst.rolls));
  const perUnique = [...rowsByVariant.values()]
    .flat()
    .some((row) =>
      rule?.perUniqueOutOf?.includes(parseRarity(row.rarity)!.outOf),
    );

  const killCount =
    rule?.killCount ?? HISCORE_NAMES.get(normalize(key.split("#")[0]));
  if (killCount) matchedKillCounts.add(killCount);
  const isCountable =
    allowLuck &&
    killCount !== undefined &&
    !RATE_ONLY_KILL_COUNTS.has(killCount) &&
    oneIn > 1 &&
    oneIn === oneInMax &&
    !perUnique &&
    // A stack adds more than one to the log, and a second rate applies in some
    // situation we can't see.
    rows.every((row) => row.quantity === "1" && !row.altRarity);

  return {
    name: rule?.name ?? key,
    oneIn,
    ...(oneInMax !== oneIn && { oneInMax }),
    ...(best.rolls !== 1 && { rolls: best.rolls }),
    ...(perUnique && { perUnique }),
    ...(isCountable && { killCount }),
  };
}

function parseRarity(rarity: string): { chance: number; outOf: number } | null {
  if (rarity === "Always") return { chance: 1, outOf: 1 };
  const match = /^~?([\d,.]+)\/([\d,.]+)$/.exec(rarity.trim());
  if (!match) return null;
  const [count, outOf] = [match[1], match[2]].map((part) =>
    Number(part.replaceAll(",", "")),
  );
  const chance = count / outOf;
  return chance > 0 && chance <= 1 ? { chance, outOf } : null;
}

function roundRate(oneIn: number): number {
  return Number(oneIn.toFixed(oneIn < 100 ? 2 : 1));
}

function normalize(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Usually a new boss, or a source the wiki names differently than we do. */
function findUnmatchedKillCounts(): string[] {
  return [...HISCORE_NAMES.values()].filter(
    (name) =>
      !matchedKillCounts.has(name) &&
      !RATE_ONLY_KILL_COUNTS.has(name) &&
      name !== "Clue Scrolls (all)",
  );
}

function describe(rates: ItemDropRates | undefined): string {
  if (!rates) return "none";
  const sources = rates.sources.map(
    (s) =>
      `${s.name} 1/${s.oneIn}${s.oneInMax ? `–1/${s.oneInMax}` : ""}${s.rolls ? ` ×${s.rolls}` : ""}${s.killCount ? "" : " (rate only)"}`,
  );
  return sources.join(", ") + (rates.more ? ` +${rates.more}` : "");
}

function render(rates: Record<number, ItemDropRates>): string {
  const lines = COLLECTION_LOG_ITEM_IDS.filter((id) => rates[id]).map(
    (id) =>
      `  ${id}: ${JSON.stringify(rates[id]).replace(/"(\w+)":/g, "$1:")}, // ${COLLECTION_LOG_ITEMS[id]}`,
  );
  return `// Generated by scripts/ts-scripts/check-drop-rates.ts from the OSRS Wiki.
// Do not edit by hand: the daily Update Game Data workflow regenerates it.
import type { ItemDropRates } from "./drop-luck";

/** Where each collection log item drops and how often, by item id. */
// prettier-ignore
export const DROP_RATES: Record<number, ItemDropRates> = {
${lines.join("\n")}
};
`;
}

function buildSummary(changes: string[], unmatched: string[]): string {
  const lines = [`### Drop Rates (${changes.length} changes)`, ""];
  if (unmatched.length > 0) {
    lines.push(
      `No drops matched these kill counts, so their items show no luck: ${unmatched.join(", ")}. If the wiki names the source differently, add it to \`scripts/ts-scripts/lib/drop-sources.ts\`.`,
      "",
    );
  }
  lines.push(...changes.slice(0, 200).map((change) => `- ${change}`));
  if (changes.length > 200) {
    lines.push(`- ...and ${changes.length - 200} more`);
  }
  return lines.join("\n") + "\n";
}
