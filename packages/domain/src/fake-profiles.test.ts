import { assert, describe, it } from "@effect/vitest";

import { QUESTS, QuestState } from "@runeprofile/runescape/quests";
import { SKILLS } from "@runeprofile/runescape/skills";

import { fakeSignOf } from "./fake-profiles.ts";
import type { Numbers } from "./progress.ts";

const skillsAt = (count: number, xp: number) =>
  Object.fromEntries(SKILLS.slice(0, count).map((name) => [name, xp]));
const questId = (name: string) =>
  QUESTS.find((quest) => quest.name === name)?.id ?? -1;

const DESERT_TREASURE = questId("Desert Treasure I");
const IKOV = questId("Temple of Ikov");
const { FINISHED, IN_PROGRESS } = QuestState;

const signOf = (skills: Numbers, quests: Numbers = {}) =>
  fakeSignOf({ skills, quests });

describe("signs of a fake profile", () => {
  it("are many skills at exactly 99", () => {
    assert.strictEqual(signOf(skillsAt(10, 13_034_431)), "skills_set_to_99");
    assert.isNull(signOf(skillsAt(9, 13_034_431)));
    assert.isNull(signOf(skillsAt(SKILLS.length, 13_034_432)));
  });

  it("are quests that need another one", () => {
    const quests = (desertTreasure: number, ikov: number) =>
      signOf({}, { [DESERT_TREASURE]: desertTreasure, [IKOV]: ikov });
    assert.strictEqual(quests(FINISHED, IN_PROGRESS), "impossible_quests");
    assert.isNull(quests(FINISHED, FINISHED));
    assert.isNull(quests(IN_PROGRESS, 0));
    // One that the plugin didn't send says nothing.
    assert.isNull(signOf({}, { [DESERT_TREASURE]: FINISHED }));
  });
});
