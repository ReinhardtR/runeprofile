import { Console, Effect } from "effect";

import {
  COLLECTION_LOG_ITEMS,
  COLLECTION_LOG_TABS,
} from "@runeprofile/runescape/collection-log";

import { Checkout } from "../platform/checkout.ts";
import { readCachedLog } from "./cached-log.ts";
import { compareLog, hasChanges } from "./changes.ts";
import { rewriteLog } from "./rewrite-log.ts";
import { copyPasteLog, summarizeLog } from "./summary.ts";

const FILE = "packages/runescape/src/collection-log.ts";

export const checkLog = Effect.fn("checkLog")(function* ({
  isWriting,
}: {
  readonly isWriting: boolean;
}) {
  const changes = compareLog(
    COLLECTION_LOG_TABS,
    COLLECTION_LOG_ITEMS,
    yield* readCachedLog(),
  );
  yield* Effect.forEach(changes.notices, (notice) => Console.log(notice));

  if (!hasChanges(changes)) {
    yield* Console.log("No changes found in collection log data.");
  } else {
    const summary = summarizeLog(changes);
    yield* Console.log(summary);
    if (isWriting) {
      const checkout = yield* Checkout;
      yield* Console.log(`\nWriting changes to ${checkout.path(FILE)}...`);
      const { text, warnings } = rewriteLog(
        yield* checkout.read(FILE),
        changes,
      );
      yield* Effect.forEach(warnings, (warning) => Console.warn(warning));
      yield* checkout.write(FILE, text);
      yield* checkout.format(FILE);
      const written = yield* checkout.writeSummary("clog", summary);
      yield* Console.log(`\nChange summary written to ${written}`);
    } else {
      yield* Effect.forEach(copyPasteLog(changes), (line) => Console.log(line));
    }
  }
  yield* Console.log("Finished checking collection log.");
});
