import {
  COLLECTION_LOG_ITEM_IDS,
  COLLECTION_LOG_TABS,
  COMBAT_ACHIEVEMENT_VARPS,
  QUESTS,
  SPECIAL_VALUABLE_DROPS,
  ValuableDropThreshold,
} from "@runeprofile/runescape";

/**
 * Kill switch for the plugin reporting collection log quantity increases from
 * the in-game loot feed. Deploying this as false stops clients sending deltas
 * without needing a plugin release.
 */
const ITEM_QUANTITY_DELTAS_ENABLED = true;
const NEW_ITEM_VARPS_ENABLED = false;

export type ManifestValuableDrop = {
  itemId: number;
  value: number;
};

export type Manifest = {
  version: number;
  pages: Record<string, string[]>;
  combatAchievementVarps: number[];
  /**
   * Quest ids to poll for state. These are the ids the game's own
   * QUEST_STATUS_GET clientscript takes, so the plugin needs nothing but the
   * list — the script does the varp read and threshold comparison itself.
   * Shipping them here decouples quest tracking from RuneLite's Quest enum,
   * which can lag a release by days; this registry is regenerated from the
   * game cache daily by the Update Game Data workflow.
   */
  questIds: number[];
  /** Minimum gp value for a drop to be recorded as valuable. */
  valuableDropThreshold: number;
  /** Items with a fixed value used instead of their GE price. */
  specialValuableDrops: ManifestValuableDrop[];
  /** Every item id tracked by the collection log. */
  collectionLogItemIds: number[];
  /** Whether clients should report collection log quantity increases. */
  itemQuantityDeltasEnabled: boolean;
  /**
   * Whether clients should credit new collection log items from the game's
   * "last obtained" varps. Off until a play session's diagnostics show the
   * varps behave as the game scripts suggest; clients only observe meanwhile.
   */
  newItemVarpsEnabled: boolean;
};

export function getManifest(): Manifest {
  const pages: Record<string, string[]> = {};

  for (const tab of COLLECTION_LOG_TABS) {
    for (const page of tab.pages) {
      pages[page.name] = page.aliases || [];
    }
  }

  return {
    // Bumped to 2 when special valuable drops + threshold were added.
    // Bumped to 3 when quest ids were added.
    // Bumped to 4 when collection log item ids + the quantity delta kill switch
    // were added.
    version: 4,
    pages,
    combatAchievementVarps: [...COMBAT_ACHIEVEMENT_VARPS],
    questIds: QUESTS.map((quest) => quest.id),
    valuableDropThreshold: ValuableDropThreshold,
    specialValuableDrops: SPECIAL_VALUABLE_DROPS.map(({ itemId, value }) => ({
      itemId,
      value,
    })),
    collectionLogItemIds: COLLECTION_LOG_ITEM_IDS,
    itemQuantityDeltasEnabled: ITEM_QUANTITY_DELTAS_ENABLED,
    newItemVarpsEnabled: NEW_ITEM_VARPS_ENABLED,
  };
}
