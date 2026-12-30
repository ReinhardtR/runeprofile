import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { Effect, Layer, Option, Schema } from "effect";
import { Command, Flag } from "effect/cli";
import { FetchHttpClient } from "effect/http";

import { CacheMirror } from "./cache/CacheMirror.ts";
import { GameCache } from "./cache/GameCache.ts";
import { OpenRs2 } from "./cache/OpenRs2.ts";
import {
  checkDiskStore,
  checkMirror,
  recordDiskStore,
  recordMirror,
} from "./cache/newCaches.ts";
import { checkLog } from "./collection-log/checkLog.ts";
import { checkAchievements } from "./combat-achievements/checkAchievements.ts";
import { Wiki } from "./drop-rates/Wiki.ts";
import { checkDropRates } from "./drop-rates/checkDropRates.ts";
import { checkLootSources } from "./loot-sources/checkLootSources.ts";
import { Bucket } from "./platform/Bucket.ts";
import { Checkout } from "./platform/Checkout.ts";
import { checkQuests } from "./quests/checkQuests.ts";

const write = Flag.Boolean("write").pipe(
  Flag.withDescription("Update the files, and summarize what changed"),
  Flag.withDefault(false),
);
const force = Flag.Boolean("force").pipe(
  Flag.withDescription("Also when it was handled before"),
  Flag.withDefault(false),
);

const fromGameCache = Layer.mergeAll(GameCache.layer, Checkout.layer);

const checkClog = Command.make("check-clog", { write }, ({ write }) =>
  checkLog(write),
).pipe(
  Command.withDescription("Compare the collection log with the game"),
  Command.provide(fromGameCache),
);

const checkCa = Command.make("check-ca", { write }, ({ write }) =>
  checkAchievements(write),
).pipe(
  Command.withDescription("Compare the combat achievements with the game"),
  Command.provide(fromGameCache),
);

const checkQuestList = Command.make("check-quests", { write }, ({ write }) =>
  checkQuests(write),
).pipe(
  Command.withDescription("Compare the quests with the game"),
  Command.provide(fromGameCache),
);

const checkSources = Command.make(
  "check-loot-sources",
  { write },
  ({ write }) => checkLootSources(write),
).pipe(
  Command.withDescription("Compare the names of loot sources with the game"),
  Command.provide(fromGameCache),
);

const checkRates = Command.make("check-drop-rates", { write }, ({ write }) =>
  checkDropRates(write),
).pipe(
  Command.withDescription("Compare the drop rates with the OSRS Wiki"),
  Command.provide(Layer.mergeAll(Wiki.layer, Checkout.layer)),
);

const checkCache = Command.make(
  "check-cache",
  {
    force,
    download: Flag.String("download").pipe(
      Flag.withDescription("Folder to put a new cache in"),
      Flag.optional,
    ),
    commit: Flag.Int("commit").pipe(
      Flag.withDescription("Record this cache as handled, and do nothing else"),
      Flag.optional,
    ),
  },
  ({ force, download, commit }) =>
    Option.match(commit, {
      onNone: () => checkDiskStore({ isForced: force, downloadTo: download }),
      onSome: recordDiskStore,
    }),
).pipe(
  Command.withDescription("Look for a new cache on OpenRS2"),
  Command.provide(Layer.mergeAll(OpenRs2.layer, Bucket.layer)),
);

const checkDataCache = Command.make(
  "check-data-cache",
  {
    force,
    commit: Flag.String("commit").pipe(
      Flag.withDescription(
        "Record this commit as handled, and do nothing else",
      ),
      Flag.withSchema(Schema.NonEmptyString),
      Flag.optional,
    ),
  },
  ({ force, commit }) =>
    Option.match(commit, {
      onNone: () => checkMirror({ isForced: force }),
      onSome: recordMirror,
    }),
).pipe(
  Command.withDescription("Look for a new cache on abextm's mirror"),
  Command.provide(Layer.mergeAll(CacheMirror.layer, Bucket.layer)),
);

Command.make("game-data").pipe(
  Command.withDescription("Keeps our game data and icons up to date"),
  Command.withSubcommands([
    checkClog,
    checkCa,
    checkQuestList,
    checkSources,
    checkRates,
    checkCache,
    checkDataCache,
  ]),
  Command.run({ version: "0.0.0" }),
  Effect.provide(Layer.provideMerge(FetchHttpClient.layer, NodeServices.layer)),
  NodeRuntime.runMain,
);
