import { Console, Effect } from "effect";

import {
  COLLECTION_LOG_ITEMS,
  COLLECTION_LOG_ITEM_IDS,
  COUNT_ONCE_COLLECTION_LOG_ITEM_IDS,
  UNCAPPED_COLLECTION_LOG_ITEM_IDS,
} from "@runeprofile/runescape";

import { Checkout } from "../platform/checkout.ts";
import { difference } from "../platform/diff.ts";
import { SourceError } from "../platform/source-error.ts";
import { sampleProfiles } from "./profile-sample.ts";
import { deriveCaps, renderCaps } from "./quantity-caps.ts";

const FILE = "packages/runescape/src/collection-log-quantity-caps.ts";

const printChanges = Effect.fn("printChanges")(function* (
  label: string,
  before: ReadonlyArray<number>,
  after: ReadonlyArray<number>,
) {
  const { added, removed } = difference(before, after);
  yield* Console.log(
    `${label}: ${after.length} (+${added.length} -${removed.length})`,
  );
  for (const id of added)
    yield* Console.log(`  + ${id} ${COLLECTION_LOG_ITEMS[id]}`);
  for (const id of removed)
    yield* Console.log(`  - ${id} ${COLLECTION_LOG_ITEMS[id]}`);
});

/**
 * The game's server decides how far the log counts an item. Nothing in the
 * cache says so, only what players' logs show.
 */
export const checkCaps = Effect.fn("checkCaps")(function* ({
  isWriting,
}: {
  readonly isWriting: boolean;
}) {
  const logItems = new Set(COLLECTION_LOG_ITEM_IDS);
  const counts = (yield* sampleProfiles).filter(({ item }) =>
    logItems.has(item),
  );
  // Would empty both lists, and cap everything.
  if (counts.length < logItems.size / 2) {
    return yield* new SourceError({
      source: "PlanetScale",
      problem: `the sample covers only ${counts.length} of ${logItems.size} log items`,
    });
  }

  const caps = deriveCaps(counts);
  yield* printChanges(
    "Uncapped",
    UNCAPPED_COLLECTION_LOG_ITEM_IDS,
    caps.uncapped,
  );
  yield* printChanges(
    "Count once",
    COUNT_ONCE_COLLECTION_LOG_ITEM_IDS,
    caps.countOnce,
  );
  if (!isWriting) {
    yield* Console.log("\nRun with --write to apply.");
    return;
  }
  const checkout = yield* Checkout;
  yield* checkout.write(FILE, renderCaps(caps));
  yield* Console.log(`\nWrote ${FILE}`);
});
