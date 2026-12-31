import { Console, Effect } from "effect";

import {
  COLLECTION_LOG_ITEMS,
  COLLECTION_LOG_ITEM_IDS,
  COLLECTION_LOG_TABS,
  getHiscoreKillCounts,
} from "@runeprofile/runescape/collection-log";
import { DROP_RATES } from "@runeprofile/runescape/drop-rates";

import { Checkout } from "../platform/checkout.ts";
import { SourceError } from "../platform/source-error.ts";
import { describeRateChanges, renderRates, summarizeRates } from "./changes.ts";
import { resolveRates } from "./rates.ts";
import { Wiki } from "./wiki.ts";

const FILE = "packages/runescape/src/drop-rates.ts";

/** Fewer items than this share of last time means the wiki gave us bad data. */
const MIN_COVERAGE = 0.95;

export const checkDropRates = Effect.fn("checkDropRates")(function* ({
  isWriting,
}: {
  readonly isWriting: boolean;
}) {
  const items = COLLECTION_LOG_ITEM_IDS.map((id) => ({
    id,
    name: COLLECTION_LOG_ITEMS[id] ?? "",
  }));
  const hiscoreNames = COLLECTION_LOG_TABS.flatMap(({ pages }) => pages)
    .flatMap(getHiscoreKillCounts)
    .map(([name]) => name);
  const names = [...new Set(items.map(({ name }) => name))];
  const { rates, unmatched } = resolveRates(
    items,
    hiscoreNames,
    yield* (yield* Wiki).drops(names),
  );

  const before = Object.keys(DROP_RATES).length;
  const after = Object.keys(rates).length;
  yield* Console.log(`Items with a drop rate: ${after} (was ${before})`);
  if (after < before * MIN_COVERAGE) {
    return yield* new SourceError({
      source: "OSRS Wiki",
      problem: `only ${after} items have a rate, was ${before}`,
    });
  }
  if (unmatched.length > 0) {
    yield* Console.log(`Kill counts without any drop: ${unmatched.join(", ")}`);
  }

  const changes = describeRateChanges(items, DROP_RATES, rates);
  yield* Console.log(`${changes.length} change(s)`);
  for (const change of changes.slice(0, 40)) yield* Console.log(`  ${change}`);
  if (changes.length === 0 || !isWriting) return;

  const checkout = yield* Checkout;
  yield* checkout.write(FILE, renderRates(items, rates));
  yield* checkout.writeSummary(
    "drop-rates",
    summarizeRates(changes, unmatched),
  );
});
