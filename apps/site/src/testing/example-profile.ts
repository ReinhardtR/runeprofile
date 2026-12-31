import type { Profile } from "@runeprofile/contract/site/profiles";

/** A made-up player with a bit of everything. */
export const exampleProfile: Profile = {
  username: "Example",
  nameContested: false,
  accountType: { id: 0, key: "normal", name: "Normal" },
  clan: { name: "Example Clan", rank: 1, icon: 1, title: "Owner" },
  groupName: null,
  gimGroupSize: null,
  defaultClogPage: "barrows chests",
  perks: null,
  recentItems: [],
  recentActivities: [
    {
      type: "level_up",
      data: { name: "Attack", level: 70 },
      createdAt: "2026-12-01 10:00:00",
    },
  ],
  skills: [{ name: "Attack", xp: 737_627 }],
  quests: [{ id: 17, name: "Cook's Assistant", state: 2, type: 0, points: 1 }],
  items: [
    {
      id: 4708,
      name: "Ahrim's hood",
      quantity: 2,
      createdAt: "2026-12-01 10:00:00",
    },
  ],
  nonHiscoreKillCounts: [],
  personalBests: [],
  personalBestTables: [],
  achievementDiaryTiers: [],
  combatAchievementTiers: [],
  combatAchievementVarps: null,
  totalCombatAchievementPoints: null,
  combatAchievementTierReached: null,
  createdAt: "2026-01-01 10:00:00",
  updatedAt: "2026-12-01 10:00:00",
};
