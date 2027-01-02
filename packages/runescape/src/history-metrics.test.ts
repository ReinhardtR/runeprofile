import { expect, test } from "vitest";

import { getMetricTotals } from "./history-metrics.ts";
import { KC_MILESTONE_BOSSES } from "./kc-milestones.ts";
import { SKILLS } from "./skills.ts";

test("every skill and boss has its own number", () => {
  const skills = SKILLS.map((name) => ({ name, xp: 1 }));
  const bosses = [...KC_MILESTONE_BOSSES.keys()];
  for (const name of SKILLS) {
    const totals = getMetricTotals({
      skills: [{ name, xp: 1 }],
      killCounts: {},
    });
    expect(totals.size, name).toBe(1);
  }
  for (const boss of bosses) {
    const totals = getMetricTotals({ skills: [], killCounts: { [boss]: 1 } });
    expect(totals.size, boss).toBe(1);
  }
  const all = getMetricTotals({
    skills,
    killCounts: Object.fromEntries(bosses.map((boss) => [boss, 1])),
  });
  expect(all.size).toBe(skills.length + bosses.length);
});

test("leaves out what isn't known", () => {
  const totals = getMetricTotals({
    skills: [
      { name: "Attack", xp: 100 },
      { name: "Mining", xp: 0 },
      { name: "Dungeoneering", xp: 5 },
    ],
    killCounts: { Zulrah: 12, "Some New Boss": 3 },
  });
  expect(totals).toEqual(
    new Map([
      [1, 100],
      [173, 12],
    ]),
  );
});
