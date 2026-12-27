// ids based on runescript:2200
export type AchievementDiary = {
  id: number;
  name: string;
  // tasks count for each tier
  tiers: [number, number, number, number];
  // varbit holding the completed tasks count of each tier
  varbits: [number, number, number, number];
};
export const ACHIEVEMENT_DIARIES = [
  {
    id: 1,
    name: "Ardougne",
    tiers: [10, 12, 12, 8],
    varbits: [6291, 6292, 6293, 6294],
  },
  {
    id: 5,
    name: "Desert",
    tiers: [11, 12, 10, 6],
    varbits: [6295, 6296, 6297, 6298],
  },
  {
    id: 2,
    name: "Falador",
    tiers: [11, 14, 11, 6],
    varbits: [6299, 6300, 6301, 6302],
  },
  {
    id: 3,
    name: "Fremennik",
    tiers: [10, 9, 9, 6],
    varbits: [6303, 6304, 6305, 6306],
  },
  {
    id: 4,
    name: "Kandarin",
    tiers: [11, 14, 11, 7],
    varbits: [6307, 6308, 6309, 6310],
  },
  {
    id: 0,
    name: "Karamja",
    tiers: [10, 19, 10, 5],
    varbits: [2423, 6288, 6289, 6290],
  },
  {
    id: 11,
    name: "Kourend & Kebos",
    tiers: [12, 13, 10, 8],
    varbits: [7933, 7934, 7935, 7936],
  },
  {
    id: 6,
    name: "Lumbridge & Draynor",
    tiers: [12, 12, 11, 6],
    varbits: [6311, 6312, 6313, 6314],
  },
  {
    id: 7,
    name: "Morytania",
    tiers: [11, 11, 10, 6],
    varbits: [6315, 6316, 6317, 6318],
  },
  {
    id: 8,
    name: "Varrock",
    tiers: [14, 13, 10, 5],
    varbits: [6319, 6320, 6321, 6322],
  },
  {
    id: 10,
    name: "Western Provinces",
    tiers: [11, 13, 13, 7],
    varbits: [6327, 6328, 6329, 6330],
  },
  {
    id: 9,
    name: "Wilderness",
    tiers: [12, 11, 10, 7],
    varbits: [6323, 6324, 6325, 6326],
  },
] satisfies AchievementDiary[];

export const ACHIEVEMENT_DIARY_TIER_NAMES = ["Easy", "Medium", "Hard", "Elite"];
export type AchievementDiaryTierName =
  (typeof ACHIEVEMENT_DIARY_TIER_NAMES)[number];

export function getAchievementDiaryById(id: number) {
  return ACHIEVEMENT_DIARIES.find((diary) => diary.id === id);
}

export function getAchievementDiaryTierTaskCount(
  areaId: number,
  tierIndex: number,
): number | undefined {
  return getAchievementDiaryById(areaId)?.tiers[tierIndex];
}

export function getAchievementDiaryAreaName(areaId: number) {
  return getAchievementDiaryById(areaId)?.name;
}

export function getAchievementDiaryTierName(tierIndex: number) {
  return ACHIEVEMENT_DIARY_TIER_NAMES[tierIndex];
}
