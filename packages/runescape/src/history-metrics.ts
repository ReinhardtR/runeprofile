/**
 * The numbers that stand for skills and bosses in the `player_history` table,
 * and the place of a skill in `player_skills`.
 * The database is full of them, so never change or reuse one. Something new gets
 * the next free number in its list; until then its history isn't recorded.
 */
export const SKILL_METRICS: Record<string, number> = {
  Attack: 1,
  Hitpoints: 2,
  Mining: 3,
  Strength: 4,
  Agility: 5,
  Smithing: 6,
  Defence: 7,
  Herblore: 8,
  Fishing: 9,
  Ranged: 10,
  Thieving: 11,
  Cooking: 12,
  Prayer: 13,
  Crafting: 14,
  Firemaking: 15,
  Magic: 16,
  Fletching: 17,
  Woodcutting: 18,
  Runecraft: 19,
  Slayer: 20,
  Farming: 21,
  Construction: 22,
  Hunter: 23,
  Sailing: 24,
};

/** By hiscore name, like the bosses with kill count milestones. */
const BOSS_METRICS: Record<string, number> = {
  "Abyssal Sire": 101,
  "Alchemical Hydra": 102,
  Amoxliatl: 103,
  Araxxor: 104,
  Artio: 105,
  "Barrows Chests": 106,
  Brutus: 107,
  Bryophyta: 108,
  Callisto: 109,
  "Calvar'ion": 110,
  Cerberus: 111,
  "Chambers of Xeric": 112,
  "Chambers of Xeric: Challenge Mode": 113,
  "Chaos Elemental": 114,
  "Chaos Fanatic": 115,
  "Commander Zilyana": 116,
  "Corporeal Beast": 117,
  "Crazy Archaeologist": 118,
  "Dagannoth Prime": 119,
  "Dagannoth Rex": 120,
  "Dagannoth Supreme": 121,
  "Deranged Archaeologist": 122,
  "Doom of Mokhaiotl": 123,
  "Duke Sucellus": 124,
  "General Graardor": 125,
  "Giant Mole": 126,
  "Grotesque Guardians": 127,
  Hespori: 128,
  "K'ril Tsutsaroth": 129,
  "Kalphite Queen": 130,
  "King Black Dragon": 131,
  Kraken: 132,
  "Kree'Arra": 133,
  "Lunar Chests": 134,
  "Mad Angel": 135,
  "Maggot King": 136,
  Mimic: 137,
  Nex: 138,
  Nightmare: 139,
  Obor: 140,
  "Phantom Muspah": 141,
  "Phosani's Nightmare": 142,
  "Rifts closed": 143,
  Sarachnis: 144,
  Scorpia: 145,
  Scurrius: 146,
  "Shellbane Gryphon": 147,
  Skotizo: 148,
  "Sol Heredit": 149,
  Spindel: 150,
  Tempoross: 151,
  "The Corrupted Gauntlet": 152,
  "The Fractured Archive": 153,
  "The Gauntlet": 154,
  "The Hueycoatl": 155,
  "The Leviathan": 156,
  "The Royal Titans": 157,
  "The Whisperer": 158,
  "Theatre of Blood": 159,
  "Theatre of Blood: Hard Mode": 160,
  "Thermonuclear Smoke Devil": 161,
  "Tombs of Amascut": 162,
  "Tombs of Amascut: Expert Mode": 163,
  "TzKal-Zuk": 164,
  "TzTok-Jad": 165,
  Vardorvis: 166,
  Venenatis: 167,
  "Vet'ion": 168,
  Vorkath: 169,
  Wintertodt: 170,
  Yama: 171,
  Zalcano: 172,
  Zulrah: 173,
};

export const isBossMetric = (metric: number) => metric > 100;

/** Skill names and hiscore names of bosses, by metric. */
export const METRIC_NAMES: ReadonlyMap<number, string> = new Map(
  [SKILL_METRICS, BOSS_METRICS].flatMap((metrics) =>
    Object.entries(metrics).map(([name, metric]) => [metric, name] as const),
  ),
);

/** XP or kill count by metric. What isn't known is left out, never zero. */
export type MetricTotals = Map<number, number>;

export function getMetricTotals(player: {
  skills: Array<{ name: string; xp: number }>;
  /** By hiscore name. */
  killCounts: Record<string, number>;
}): MetricTotals {
  return new Map([
    ...player.skills.flatMap(({ name, xp }) =>
      toEntry(SKILL_METRICS[name], xp),
    ),
    ...Object.entries(player.killCounts).flatMap(([boss, kc]) =>
      toEntry(BOSS_METRICS[boss], kc),
    ),
  ]);
}

const toEntry = (
  metric: number | undefined,
  total: number,
): Array<[number, number]> =>
  metric === undefined || total <= 0 ? [] : [[metric, total]];
