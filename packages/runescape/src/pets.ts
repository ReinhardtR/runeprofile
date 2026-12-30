import { COLLECTION_LOG_ITEMS, COLLECTION_LOG_TABS } from "./collection-log.ts";

/**
 * Npcs that drop a pet, by the name the game gives them. The plugin falls back
 * on these when the game does not say which pet dropped, so only npcs whose
 * loot shows up as an npc kill belong here: raids, skilling and reward chests
 * do not. A pet missing here is still tracked when the game names it.
 */
export const PET_NPCS: Record<number, string[]> = {
  11995: ["Chaos Elemental", "Chaos Fanatic"],
  12643: ["Dagannoth Supreme"],
  12644: ["Dagannoth Prime"],
  12645: ["Dagannoth Rex"],
  12646: ["Giant Mole"],
  12647: ["Kalphite Queen"],
  12648: ["Thermonuclear smoke devil"],
  12649: ["Kree'arra"],
  12650: ["General Graardor"],
  12651: ["Commander Zilyana"],
  12652: ["K'ril Tsutsaroth"],
  12653: ["King Black Dragon"],
  12655: ["Kraken"],
  12816: ["Corporeal Beast"],
  12921: ["Zulrah"],
  13177: ["Venenatis", "Spindel"],
  13178: ["Callisto", "Artio"],
  13179: ["Vet'ion", "Calvar'ion"],
  13181: ["Scorpia"],
  13247: ["Cerberus"],
  21273: ["Skotizo"],
  21748: ["Dusk"],
  21992: ["Vorkath"],
  22746: ["Alchemical Hydra"],
  23495: ["Sarachnis"],
  24491: ["The Nightmare", "Phosani's Nightmare"],
  26348: ["Nex"],
  27590: ["Phantom Muspah"],
  28246: ["The Whisperer"],
  28248: ["Vardorvis"],
  28250: ["Duke Sucellus"],
  28252: ["The Leviathan"],
  28801: ["Scurrius"],
  29836: ["Araxxor"],
  30152: ["The Hueycoatl"],
  30154: ["Amoxliatl"],
  30622: ["Branda the Fire Queen", "Eldric the Ice King"],
  30888: ["Yama"],
  33124: ["Brutus", "Demonic Brutus"],
  33642: ["Maggot King"],
};

export type Pet = {
  itemId: number;
  name: string;
  npcs: string[];
};

const PET_ITEM_IDS =
  COLLECTION_LOG_TABS.flatMap((tab) => tab.pages).find(
    (page) => page.name === "All Pets",
  )?.items ?? [];

export const PETS: Pet[] = PET_ITEM_IDS.map((itemId) => ({
  itemId,
  name: COLLECTION_LOG_ITEMS[itemId] ?? "",
  npcs: PET_NPCS[itemId] ?? [],
}));

const PET_ITEM_ID_SET = new Set(PET_ITEM_IDS);

export function isPet(itemId: number): boolean {
  return PET_ITEM_ID_SET.has(itemId);
}
