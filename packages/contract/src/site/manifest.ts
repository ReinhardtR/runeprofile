import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { CachePolicy } from "../cache-policy.ts";

const Ids = Schema.Array(Schema.Finite);

/**
 * What the plugin has to know about the game. It comes from us, so something new
 * in the game needs no new version of the plugin.
 */
export const Manifest = Schema.Struct({
  version: Schema.Finite,
  /** The other names of each collection log page, for `!log`. */
  pages: Schema.Record(Schema.String, Schema.Array(Schema.String)),
  /** For plugin versions from before `trackedVarps`. */
  combatAchievementVarps: Ids,
  /** As the game's own script for the state of a quest takes them. */
  questIds: Ids,
  /** In gp. */
  valuableDropThreshold: Schema.Finite,
  /** Items that are worth something else than their price. */
  specialValuableDrops: Schema.Array(
    Schema.Struct({ itemId: Schema.Finite, value: Schema.Finite }),
  ),
  collectionLogItemIds: Ids,
  /** To tell which one dropped when the game doesn't. */
  pets: Schema.Array(
    Schema.Struct({
      itemId: Schema.Finite,
      name: Schema.String,
      npcs: Schema.Array(Schema.String),
    }),
  ),
  /**
   * The variables of the game to send with every sync. The plugin doesn't know
   * what they mean.
   */
  trackedVarps: Ids,
  trackedVarbits: Ids,
});
export interface Manifest extends Schema.Schema.Type<typeof Manifest> {}

export class ManifestGroup extends HttpApiGroup.make("manifest").add(
  // It is made of constants, so a cache of ours would only delay changes.
  HttpApiEndpoint.get("get", "/manifest", { success: Manifest }).annotate(
    CachePolicy,
    { cache: null, control: "public, max-age=300" },
  ),
) {}
