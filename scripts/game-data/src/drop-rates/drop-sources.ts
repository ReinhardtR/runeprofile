// The hand-written part of the drop rates: how the wiki's sources relate to our
// kill counts, and where "kills times rate" would be misleading.

interface SourceRule {
  /** Name to show, when the wiki's is a reward chest. */
  readonly name?: string;
  /** Hiscore activity that counts it. Defaults to the one named like the source. */
  readonly killCount?: string;
  /** Rolls per kill, where the wiki's row leaves it out. */
  readonly rolls?: number;
  /** Which rarity denominators are rolled only after the kill gave a unique. */
  readonly perUniqueOutOf?: ReadonlyArray<number>;
}

/** By the wiki's source name, optionally with "#variant" for just that one. */
export const SOURCE_RULES: Readonly<Record<string, SourceRule>> = {
  "Chest (Barrows)": { name: "Barrows", killCount: "Barrows Chests" },
  "Chest (Bryophyta's lair)": { name: "Bryophyta", killCount: "Bryophyta" },
  "Chest (Obor's lair)": { name: "Obor", killCount: "Obor" },
  "Lunar Chest": { name: "Moons of Peril" },
  "Reward pool": { name: "Tempoross reward pool" },
  "Reward Cart": { name: "Wintertodt reward cart" },
  "Rewards Chest (Fortis Colosseum)": {
    name: "Fortis Colosseum",
    killCount: "Sol Heredit",
  },
  "Reward Chest (The Gauntlet)#Regular": {
    name: "The Gauntlet",
    killCount: "The Gauntlet",
  },
  "Reward Chest (The Gauntlet)#Corrupted": {
    name: "The Corrupted Gauntlet",
    killCount: "The Corrupted Gauntlet",
  },

  // The wiki lists the chance per roll; these are the average rolls per casket.
  "Reward casket (beginner)": {
    name: "Beginner clue",
    killCount: "Clue Scrolls (beginner)",
    rolls: 2,
  },
  "Reward casket (easy)": {
    name: "Easy clue",
    killCount: "Clue Scrolls (easy)",
    rolls: 3,
  },
  "Reward casket (medium)": {
    name: "Medium clue",
    killCount: "Clue Scrolls (medium)",
    rolls: 4,
  },
  "Reward casket (hard)": {
    name: "Hard clue",
    killCount: "Clue Scrolls (hard)",
    rolls: 5,
  },
  "Reward casket (elite)": {
    name: "Elite clue",
    killCount: "Clue Scrolls (elite)",
    rolls: 5,
  },
  "Reward casket (master)": {
    name: "Master clue",
    killCount: "Clue Scrolls (master)",
    rolls: 6,
  },

  // Raids: the chance of a unique depends on points, team size and level.
  "Ancient chest": { name: "Chambers of Xeric", perUniqueOutOf: [60, 56, 53] },
  "Monumental chest": { name: "Theatre of Blood", perUniqueOutOf: [19, 18] },
  "Chest (Tombs of Amascut)": {
    name: "Tombs of Amascut",
    perUniqueOutOf: [24],
  },
  "Chest (The Fractured Archive)": {
    name: "The Fractured Archive",
    perUniqueOutOf: [15],
  },
};

/** Rolled once per kill, on top of the source's usual rolls. */
export const SINGLE_ROLL_ITEMS = new Set(["Bloodhound"]);

/** Kill counts that don't say how many chances a player had at the drops. */
export const RATE_ONLY_KILL_COUNTS = new Set([
  // Depends on contribution, team size or how far the player got.
  "Callisto",
  "Venenatis",
  "Vet'ion",
  "Nex",
  "Nightmare",
  "The Hueycoatl",
  "The Royal Titans",
  "Zalcano",
  "Yama",
  "Doom of Mokhaiotl",
  "Chambers of Xeric",
  "Chambers of Xeric: Challenge Mode",
  "Theatre of Blood",
  "Theatre of Blood: Hard Mode",
  "Tombs of Amascut",
  "Tombs of Amascut: Expert Mode",
  "The Fractured Archive",
  // Moons: a duplicate is swapped for a missing piece.
  "Lunar Chests",
  // Rewards are bought or claimed separately from the kill count.
  "Tempoross",
  "Wintertodt",
  "Rifts closed",
]);

/** Items whose odds change from kill to kill. */
export const RATE_ONLY_ITEMS = new Set([
  // Needs three invisible rolls, so nobody gets it early.
  "Bellator vestige",
  "Magus vestige",
  "Ultor vestige",
  "Venator vestige",
  // Drops from every kill, but only kills with a key used are counted.
  "Giant key",
  "Mossy key",
  // Only rolled for the top damage dealer, while everyone gets the kill count.
  "Scurry",
  // Gets more common the longer it takes.
  "Frozen tablet",
  "Scarred tablet",
  "Sirenic tablet",
  "Strangled tablet",
  "Slepey tablet",
  // Guaranteed at 50 kills.
  "Vorkath's head",
  // A duplicate is swapped for a missing piece.
  "Noxious blade",
  "Noxious point",
  "Noxious pommel",
]);

/** Special versions that share the normal one's kill count. */
export const IGNORED_VARIANTS = new Set(["Awakened", "Contract", "Take pages"]);
