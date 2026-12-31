import { SKILL_METRICS } from "@runeprofile/runescape/history-metrics";
import { QuestState } from "@runeprofile/runescape/quests";

/** What a list has when we don't know the XP of the skill in that place. */
export const UNKNOWN_XP = -1;

/** The skills we know the XP of. Null when nothing is saved. */
export const skillsOf = (xp: ReadonlyArray<number> | null) =>
  Object.entries(SKILL_METRICS)
    .map(([name, number]) => ({ name, xp: xp?.[number - 1] ?? UNKNOWN_XP }))
    .filter((skill) => skill.xp !== UNKNOWN_XP);

/** The list to save for these skills. */
export const xpListOf = (
  skills: ReadonlyArray<{ readonly name: string; readonly xp: number }>,
) => {
  const xp = new Map(skills.map((skill) => [skill.name, skill.xp]));
  return Object.entries(SKILL_METRICS)
    .sort(([, a], [, b]) => a - b)
    .map(([name]) => xp.get(name) ?? UNKNOWN_XP);
};

/** The quests a player started or finished. The others aren't listed. */
export const questsOf = (saved: {
  readonly started: ReadonlyArray<number>;
  readonly finished: ReadonlyArray<number>;
}) =>
  [
    ...saved.started.map((id) => ({ id, state: QuestState.IN_PROGRESS })),
    ...saved.finished.map((id) => ({ id, state: QuestState.FINISHED })),
  ].sort((a, b) => a.id - b.id);

/** The diary tiers we have a count for. */
export const diaryTiersOf = (saved: {
  /** The area times ten, plus the tier. */
  readonly tiers: ReadonlyArray<number>;
  readonly counts: ReadonlyArray<number>;
}) =>
  saved.tiers
    .map((tier, i) => ({
      areaId: Math.floor(tier / 10),
      tier: tier % 10,
      completedCount: saved.counts[i] ?? 0,
    }))
    .sort((a, b) => a.areaId - b.areaId || a.tier - b.tier);

/** The items in a player's collection log. */
export const itemsOf = <LoggedAt>(saved: {
  readonly ids: ReadonlyArray<number>;
  readonly quantities: ReadonlyArray<number>;
  readonly loggedAt: ReadonlyArray<LoggedAt>;
}) =>
  saved.ids.flatMap((id, i) => {
    const createdAt = saved.loggedAt[i];
    return createdAt === undefined
      ? []
      : [{ id, quantity: saved.quantities[i] ?? 0, createdAt }];
  });
