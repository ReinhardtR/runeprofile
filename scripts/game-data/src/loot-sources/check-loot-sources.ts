import { Console, Effect, Option } from "effect";

import { COLLECTION_LOG_ITEMS } from "@runeprofile/runescape/collection-log";
import { SPECIAL_VALUABLE_DROPS } from "@runeprofile/runescape/valuable-drops";

import { GameCache } from "../cache/game-cache.ts";
import { Checkout } from "../platform/checkout.ts";
import { SourceError } from "../platform/source-error.ts";
import { EVENTS_ENUM, findDisagreements, makeRegistries } from "./names.ts";
import {
  compareRegistries,
  renderRegistries,
  summarizeRegistries,
} from "./registry-file.ts";

const FILE = "packages/runescape/src/loot-sources.ts";

const logItems = new Map(
  Object.entries(COLLECTION_LOG_ITEMS).map(([id, name]) => [Number(id), name]),
);

const readRegistries = Effect.fnUntraced(function* () {
  const cache = yield* GameCache;
  const npcs = yield* cache.npcs;
  const objects = yield* cache.objects;
  const items = yield* cache.items;
  const events = yield* cache.enum(EVENTS_ENUM);
  if (Option.isNone(events)) {
    return yield* new SourceError({
      source: "Game cache",
      problem: `no loot event enum ${EVENTS_ENUM}`,
    });
  }
  return makeRegistries({
    npcs,
    objects,
    items,
    events: events.value,
    otherItems: new Set([
      ...SPECIAL_VALUABLE_DROPS.map(({ itemId }) => itemId),
      ...logItems.keys(),
    ]),
  });
});

const listSome = (all: ReadonlyArray<string>, max: number) => [
  ...all.slice(0, max).map((one) => `  ${one}`),
  ...(all.length > max ? [`  ...and ${all.length - max} more`] : []),
];

export const checkLootSources = Effect.fn("checkLootSources")(function* ({
  isWriting,
}: {
  readonly isWriting: boolean;
}) {
  const registries = yield* readRegistries();
  for (const { label, entries } of registries) {
    const { length } = JSON.stringify(Object.fromEntries(entries));
    yield* Console.log(
      `${label}: ${entries.size} entries, ${(length / 1024).toFixed(0)} KB`,
    );
  }

  const disagreements = findDisagreements(registries, logItems);
  if (disagreements.length > 0) {
    return yield* new SourceError({
      source: "Game cache",
      problem: `item names disagree with the collection log:\n${listSome(disagreements, 20).join("\n")}`,
    });
  }
  yield* Console.log(
    `Cross-checked ${logItems.size} collection log item names: all present and matching.`,
  );

  const checkout = yield* Checkout;
  const changes = compareRegistries(yield* checkout.read(FILE), registries);
  if (changes.length === 0) {
    yield* Console.log("\nNo changes.");
  } else {
    yield* Console.log(`\n${changes.length} change(s):`);
    const texts = changes.map(({ text }) => text);
    yield* Effect.forEach(listSome(texts, 40), (line) => Console.log(line));
    if (isWriting) {
      yield* Console.log(`\nWriting ${checkout.path(FILE)}...`);
      yield* checkout.write(FILE, renderRegistries(registries));
      yield* Console.log("File saved.");
      const written = yield* checkout.writeSummary(
        "loot-sources",
        summarizeRegistries(registries, changes),
      );
      yield* Console.log(`\nChange summary written to ${written}`);
    } else {
      yield* Console.log("\nRun with --write to apply.");
    }
  }
  yield* Console.log("Finished checking loot sources.");
});
