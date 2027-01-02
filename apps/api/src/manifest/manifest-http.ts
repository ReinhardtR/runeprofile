import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import type { Manifest } from "@runeprofile/contract/site/manifest";
import { ValuableDropThreshold } from "@runeprofile/runescape/activities";
import {
  TRACKED_VARBITS,
  TRACKED_VARPS,
} from "@runeprofile/runescape/client-variables";
import {
  COLLECTION_LOG_ITEM_IDS,
  COLLECTION_LOG_TABS,
} from "@runeprofile/runescape/collection-log";
import { COMBAT_ACHIEVEMENT_VARPS } from "@runeprofile/runescape/combat-achievements";
import { PETS } from "@runeprofile/runescape/pets";
import { QUESTS } from "@runeprofile/runescape/quests";
import { SPECIAL_VALUABLE_DROPS } from "@runeprofile/runescape/valuable-drops";

import { Api } from "../site/api.ts";

const manifest: Manifest = {
  /** One higher with everything that is added. */
  version: 6,
  pages: Object.fromEntries(
    COLLECTION_LOG_TABS.flatMap((tab) => tab.pages).map(
      ({ name, aliases = [] }) => [name, aliases],
    ),
  ),
  combatAchievementVarps: COMBAT_ACHIEVEMENT_VARPS,
  questIds: QUESTS.map(({ id }) => id),
  valuableDropThreshold: ValuableDropThreshold,
  specialValuableDrops: SPECIAL_VALUABLE_DROPS,
  collectionLogItemIds: COLLECTION_LOG_ITEM_IDS,
  pets: PETS,
  trackedVarps: TRACKED_VARPS,
  trackedVarbits: TRACKED_VARBITS,
};

export const ManifestHttp = HttpApiBuilder.group(Api, "manifest", (handlers) =>
  handlers.handle("get", () => Effect.succeed(manifest)),
);
