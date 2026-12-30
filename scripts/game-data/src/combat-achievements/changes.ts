import type { CombatAchievementTask } from "@runeprofile/runescape/combat-achievements";

import { difference, isSameList } from "../platform/diff.ts";
import type { CachedAchievements, CachedTask } from "./cached-achievements.ts";

const FIELDS = [
  "tierId",
  "name",
  "description",
  "type",
  "monster",
  "gimExemptMaxGroupSize",
] as const;

interface OurAchievements {
  readonly tasks: ReadonlyArray<CombatAchievementTask>;
  readonly bosses: ReadonlyArray<string>;
  readonly varps: ReadonlyArray<number>;
  readonly types: ReadonlyArray<string>;
}

export const compareAchievements = (
  ours: OurAchievements,
  cached: CachedAchievements,
) => {
  const before = new Map(ours.tasks.map((task) => [task.index, task]));
  const after = new Set(cached.tasks.map(({ index }) => index));
  const bosses = difference(ours.bosses, cached.bosses);
  return {
    newTasks: cached.tasks.filter(({ index }) => !before.has(index)),
    removedTasks: ours.tasks.filter(({ index }) => !after.has(index)),
    changedFields: cached.tasks.flatMap((task) => {
      const existing: CachedTask | undefined = before.get(task.index);
      if (!existing) return [];
      return FIELDS.filter((field) => existing[field] !== task[field]).map(
        (field) => ({
          index: task.index,
          field,
          oldValue: existing[field],
          newValue: task[field],
        }),
      );
    }),
    newBosses: bosses.added,
    removedBosses: bosses.removed,
    newTypes: [...new Set(cached.tasks.map(({ type }) => type))].filter(
      (type) => !ours.types.includes(type),
    ),
    newVarps: difference(ours.varps, cached.varps).added,
    haveVarpsChanged: !isSameList(ours.varps, cached.varps),
  };
};

export type AchievementChanges = ReturnType<typeof compareAchievements>;

export const hasChanges = (changes: AchievementChanges) =>
  changes.newTasks.length > 0 ||
  changes.removedTasks.length > 0 ||
  changes.changedFields.length > 0 ||
  changes.newBosses.length > 0 ||
  changes.removedBosses.length > 0 ||
  changes.haveVarpsChanged;

const section = (title: string, lines: ReadonlyArray<string>) =>
  lines.length === 0 ? [] : [`### ${title} (${lines.length})\n`, ...lines, ""];

export const summarizeAchievements = (changes: AchievementChanges): string =>
  [
    "## Combat Achievements Update Summary\n",
    ...section(
      "New Completion Varps",
      changes.newVarps.map((id) => `- \`${id}\``),
    ),
    ...(changes.newTypes.length === 0
      ? []
      : [
          `> ⚠️ **New task type(s) found:** ${changes.newTypes.map((type) => `\`${type}\``).join(", ")}. Add these to \`COMBAT_ACHIEVEMENT_TASK_TYPES\` or the package will not type-check.\n`,
        ]),
    ...section(
      "New Tasks",
      changes.newTasks.map(
        (task) =>
          `- \`${task.index}\` **${task.name}** (tier ${task.tierId}, ${task.monster}) — ${task.description}`,
      ),
    ),
    ...section(
      "Changed Tasks",
      changes.changedFields.map(
        ({ index, field, oldValue, newValue }) =>
          `- \`${index}\` ${field}: ~~${oldValue ?? "none"}~~ → ${newValue ?? "none"}`,
      ),
    ),
    ...section(
      "Removed Tasks",
      changes.removedTasks.map(
        ({ index, name }) => `- \`${index}\` **${name}**`,
      ),
    ),
    ...section(
      "New Bosses",
      changes.newBosses.map((name) => `- ${name}`),
    ),
    ...section(
      "Removed Bosses",
      changes.removedBosses.map((name) => `- ${name}`),
    ),
  ].join("\n");
