import { Case } from "effect/ui/testing";

import { exampleProfile } from "../../testing/example-profile.ts";
import { CombatAchievements } from "./combat-achievements.ts";
import { filtersOf } from "./filters.ts";

const tasks = { profile: exampleProfile, filters: filtersOf({}) };

export const CombatAchievementsCases = Case.make(CombatAchievements, {
  tasks: { props: tasks },
  noTasks: {
    props: { ...tasks, filters: { ...tasks.filters, completion: "completed" } },
  },
  bosses: {
    props: { ...tasks, filters: { ...tasks.filters, view: "bosses" } },
  },
  unfinishedBosses: {
    props: {
      ...tasks,
      filters: { ...tasks.filters, view: "bosses", bosses: "incomplete" },
    },
  },
});
