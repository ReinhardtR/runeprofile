export const BAN_REASONS = {
  private_server: "Private server",
  fake_data: "Fake data",
  abuse: "Abuse",
  other: "Other",
} as const;
export type BanReason = keyof typeof BAN_REASONS;

/** What a new profile can have that nobody in the real game can. */
export const FAKE_SIGNS = {
  skills_set_to_99: "Many skills at exactly the XP of level 99",
  impossible_quests: "Desert Treasure I done without Temple of Ikov",
} as const;
export type FakeSign = keyof typeof FAKE_SIGNS;
