import {
  COLLECTION_LOG_ITEM_IDS,
  COLLECTION_LOG_TABS,
  COMBAT_ACHIEVEMENT_VARPS,
  PETS,
  type Pet,
  QUESTS,
  SPECIAL_VALUABLE_DROPS,
  ValuableDropThreshold,
} from "@runeprofile/runescape";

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
  /** Pets, for the plugin to tell which one dropped when the game does not. */
  pets: Pet[];
  /**
   * Client varps and varbits the plugin watches. For now it only writes them
   * to its diagnostics log, to learn which hold kill counts the hiscores
   * lack. Ids can be added here without a plugin release.
   */
  trackedVarps: number[];
  trackedVarbits: number[];
};

const TRACKED_VARPS = [
  4480, // TOTAL_MIXOLOGY_ORDERS
  4240, // WGS_TORMENTED_DEMON_KILLCOUNT
  3397, // TOTAL_GOTR_KILLS, a control: also on the hiscores
  2048, // COLLECTION_CATEGORY_COUNT, the open log page's counts
  2941, // COLLECTION_CATEGORY_COUNT2
  2942, // COLLECTION_CATEGORY_COUNT3
];

const TRACKED_VARBITS = [
  4768, // BARBASSAULT_GAMBLECOUNT
  11960, // COLLECTION_ALUFT_EASY_DELIVERIES
  11961, // COLLECTION_ALUFT_HARD_DELIVERIES
];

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
    // Bumped to 4 when collection log item ids were added.
    // Bumped to 5 when pets were added.
    // Bumped to 6 when tracked varps and varbits were added.
    version: 6,
    pages,
    combatAchievementVarps: [...COMBAT_ACHIEVEMENT_VARPS],
    questIds: QUESTS.map((quest) => quest.id),
    valuableDropThreshold: ValuableDropThreshold,
    specialValuableDrops: SPECIAL_VALUABLE_DROPS.map(({ itemId, value }) => ({
      itemId,
      value,
    })),
    collectionLogItemIds: COLLECTION_LOG_ITEM_IDS,
    pets: PETS,
    trackedVarps: TRACKED_VARPS,
    trackedVarbits: TRACKED_VARBITS,
  };
}
