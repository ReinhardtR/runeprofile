import { Console, Effect } from "effect";

import {
  COMBAT_ACHIEVEMENT_BOSSES,
  COMBAT_ACHIEVEMENT_TASKS,
  COMBAT_ACHIEVEMENT_TASK_TYPES,
  COMBAT_ACHIEVEMENT_VARPS,
} from "@runeprofile/runescape/combat-achievements";

import { Checkout } from "../platform/checkout.ts";
import { SourceError } from "../platform/source-error.ts";
import { readCachedAchievements } from "./cached-achievements.ts";
import {
  compareAchievements,
  hasChanges,
  summarizeAchievements,
} from "./changes.ts";
import { rewriteAchievements } from "./rewrite-achievements.ts";

const FILE = "packages/runescape/src/combat-achievements.ts";

export const checkAchievements = Effect.fn("checkAchievements")(function* ({
  isWriting,
}: {
  readonly isWriting: boolean;
}) {
  const cached = yield* readCachedAchievements();
  const { tasks, varps } = cached;
  const last = tasks.at(-1);
  if (!last) {
    return yield* new SourceError({
      source: "Game cache",
      problem: "no combat achievement tasks",
    });
  }
  if (last.index >= varps.length * 32) {
    return yield* new SourceError({
      source: "Game cache",
      problem: `task ${last.index} does not fit in ${varps.length} varps (${varps.length * 32} bits), so one is missing`,
    });
  }

  const changes = compareAchievements(
    {
      tasks: COMBAT_ACHIEVEMENT_TASKS,
      bosses: COMBAT_ACHIEVEMENT_BOSSES,
      varps: COMBAT_ACHIEVEMENT_VARPS,
      types: COMBAT_ACHIEVEMENT_TASK_TYPES,
    },
    cached,
  );
  if (!hasChanges(changes)) {
    yield* Console.log("No changes found in combat achievement data.");
  } else {
    const summary = summarizeAchievements(changes);
    yield* Console.log(summary);
    if (isWriting) {
      const checkout = yield* Checkout;
      yield* Console.log(`\nWriting changes to ${checkout.path(FILE)}...`);
      const result = rewriteAchievements(yield* checkout.read(FILE), cached);
      if ("missing" in result) {
        return yield* new SourceError({
          source: FILE,
          problem: `could not locate ${result.missing}`,
        });
      }
      yield* checkout.write(FILE, result.text);
      yield* Console.log("File saved.");
      const written = yield* checkout.writeSummary("ca", summary);
      yield* Console.log(`\nChange summary written to ${written}`);
    }
  }
  yield* Console.log("Finished checking combat achievements.");
});
