import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { Config, Effect, Layer, Option, Schema } from "effect";
import { Command, Flag } from "effect/cli";
import { Digest } from "effect/crypto";
import { FetchHttpClient } from "effect/http";

import { CacheMirror } from "./cache/cache-mirror.ts";
import { GameCache } from "./cache/game-cache.ts";
import {
  checkDiskStore,
  checkMirror,
  recordDiskStore,
  recordMirror,
} from "./cache/new-caches.ts";
import { OpenRs2 } from "./cache/open-rs2.ts";
import { checkCaps } from "./collection-log/check-caps.ts";
import { checkLog } from "./collection-log/check-log.ts";
import { checkAchievements } from "./combat-achievements/check-achievements.ts";
import { checkDropRates } from "./drop-rates/check-drop-rates.ts";
import { Wiki } from "./drop-rates/wiki.ts";
import { syncItemIcons } from "./icons/sync-item-icons.ts";
import { updateSpriteIcons } from "./icons/update-sprite-icons.ts";
import { checkLootSources } from "./loot-sources/check-loot-sources.ts";
import { drawPanelThemes } from "./panel-themes/draw-panel-themes.ts";
import { Bucket } from "./platform/bucket.ts";
import { Checkout } from "./platform/checkout.ts";
import { checkQuests } from "./quests/check-quests.ts";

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
  checkLog({ isWriting: write }),
).pipe(
  Command.withDescription("Compare the collection log with the game"),
  Command.provide(fromGameCache),
);

const checkClogCaps = Command.make("check-clog-caps", { write }, ({ write }) =>
  checkCaps({ isWriting: write }),
).pipe(
  Command.withDescription("Find out how far the game counts each log item"),
  Command.provide(Checkout.layer),
);

const checkCa = Command.make("check-ca", { write }, ({ write }) =>
  checkAchievements({ isWriting: write }),
).pipe(
  Command.withDescription("Compare the combat achievements with the game"),
  Command.provide(fromGameCache),
);

const checkQuestList = Command.make("check-quests", { write }, ({ write }) =>
  checkQuests({ isWriting: write }),
).pipe(
  Command.withDescription("Compare the quests with the game"),
  Command.provide(fromGameCache),
);

const checkSources = Command.make(
  "check-loot-sources",
  { write },
  ({ write }) => checkLootSources({ isWriting: write }),
).pipe(
  Command.withDescription("Compare the names of loot sources with the game"),
  Command.provide(fromGameCache),
);

const checkRates = Command.make("check-drop-rates", { write }, ({ write }) =>
  checkDropRates({ isWriting: write }),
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

const updateSprites = Command.make(
  "update-sprite-icons",
  {
    cacheDir: Flag.String("cache-dir").pipe(
      Flag.withDescription("Disk store to read, instead of OSRS_CACHE_DIR"),
      Flag.withFallbackConfig(Config.String("OSRS_CACHE_DIR")),
    ),
  },
  updateSpriteIcons,
).pipe(
  Command.withDescription("Redraw the icons of the hiscores and clan ranks"),
  Command.provide(({ cacheDir }) =>
    Layer.mergeAll(GameCache.layerDisk(cacheDir), Checkout.layer),
  ),
);

const syncItems = Command.make(
  "sync-item-icons",
  {
    force: Flag.Boolean("force").pipe(
      Flag.withDescription("Also upload icons that didn't change"),
      Flag.withDefault(false),
    ),
    dryRun: Flag.Boolean("dry-run").pipe(
      Flag.withDescription("Only print what would be uploaded"),
      Flag.withDefault(false),
    ),
    cacheDir: Flag.String("cache-dir").pipe(
      Flag.withDescription("Draw from this disk store, not from a new one"),
      Flag.optional,
    ),
    iconsDir: Flag.String("icons-dir").pipe(
      Flag.withDescription("Upload the icons in this folder, draw nothing"),
      Flag.optional,
    ),
  },
  ({ force, cacheDir, iconsDir }) =>
    syncItemIcons({
      isForced: force,
      cacheFolder: cacheDir,
      iconsFolder: iconsDir,
    }),
).pipe(
  Command.withDescription("Upload an icon for every item, and the atlas"),
  Command.provide(({ dryRun }) =>
    Layer.mergeAll(
      OpenRs2.layer,
      Digest.layerWebCrypto,
      dryRun ? Bucket.layerDryRun : Bucket.layer,
    ),
  ),
);

const drawThemes = Command.make("draw-panel-themes", {}, drawPanelThemes).pipe(
  Command.withDescription("Draw the panel themes of supporters"),
  Command.provide(Checkout.layer),
);

Command.make("game-data").pipe(
  Command.withDescription("Keeps our game data and icons up to date"),
  Command.withSubcommands([
    checkClog,
    checkClogCaps,
    checkCa,
    checkQuestList,
    checkSources,
    checkRates,
    checkCache,
    checkDataCache,
    updateSprites,
    syncItems,
    drawThemes,
  ]),
  Command.run({ version: "0.0.0" }),
  Effect.provide(Layer.provideMerge(FetchHttpClient.layer, NodeServices.layer)),
  NodeRuntime.runMain,
);
