import { Console, Effect } from "effect";

import { QUESTS } from "@runeprofile/runescape/quests";

import { Checkout } from "../platform/checkout.ts";
import { SourceError } from "../platform/source-error.ts";
import { readCachedQuests } from "./cached-quests.ts";
import {
  compareQuests,
  hasChanges,
  rewriteQuests,
  summarizeQuests,
} from "./changes.ts";

const FILE = "packages/runescape/src/quests.ts";

export const checkQuests = Effect.fn("checkQuests")(function* ({
  isWriting,
}: {
  readonly isWriting: boolean;
}) {
  const quests = yield* readCachedQuests();
  yield* Console.log(`Loaded ${quests.length} quests from the game cache.`);

  const changes = compareQuests(QUESTS, quests);
  if (!hasChanges(changes)) {
    yield* Console.log("No changes found in quest data.");
  } else {
    const summary = summarizeQuests(changes);
    yield* Console.log(summary);
    if (isWriting) {
      const checkout = yield* Checkout;
      yield* Console.log(`\nWriting changes to ${checkout.path(FILE)}...`);
      const text = rewriteQuests(yield* checkout.read(FILE), quests);
      if (text === undefined) {
        return yield* new SourceError({
          source: FILE,
          problem: "could not locate QUESTS",
        });
      }
      yield* checkout.write(FILE, text);
      yield* Console.log("File saved.");
      const written = yield* checkout.writeSummary("quests", summary);
      yield* Console.log(`\nChange summary written to ${written}`);
    }
  }
  yield* Console.log("Finished checking quests.");
});
