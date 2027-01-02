/** The ranks the game gives, and from how many items. */
export const CLOG_RANKS = [
  { name: "bronze", slots: 0 },
  { name: "iron", slots: 300 },
  { name: "steel", slots: 500 },
  { name: "black", slots: 700 },
  { name: "mithril", slots: 900 },
  { name: "adamant", slots: 1000 },
  { name: "rune", slots: 1100 },
  { name: "dragon", slots: 1200 },
  { name: "gilded", slots: 1400 },
] as const;

export const clogRankAt = (obtained: number) =>
  CLOG_RANKS.findLast(({ slots }) => obtained >= slots)?.name ?? "bronze";
