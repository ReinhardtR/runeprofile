import { describe, expect, test } from "vitest";

import {
  type FakeProfile,
  describeFakeProfile,
} from "./fake-profile-report.ts";
import { QUESTS, QuestState } from "./quests.ts";
import { SKILLS } from "./skills.ts";

const NOW = new Date("2026-12-31T12:00:00Z");
const setTo99 = Object.fromEntries(
  SKILLS.map((name) => [name, name === "Sailing" ? 0 : 13_034_431]),
);
const describeOne = (profile: Partial<FakeProfile> = {}) =>
  describeFakeProfile(
    {
      sign: "skills_set_to_99",
      accountType: 1,
      clan: { name: "The Pax" },
      skills: setTo99,
      quests: { [QUESTS[0]!.id]: QuestState.FINISHED },
      items: { 1: 1, 2: 0, 3: 5 },
      hiscores: null,
      sameNameUpdatedAt: null,
      ...profile,
    },
    NOW,
  );

describe("what an admin sees of a fake profile", () => {
  test("has nothing to compare for a name the hiscores don't know", () => {
    expect(describeOne()).toEqual({
      Sign: "Many skills at exactly the XP of level 99",
      "Set to exactly 99": "23 skills",
      "Account type": "Ironman",
      "Total level": "2,278",
      "Total XP": "299,791,913",
      Hiscores: "Unknown name",
      Quests: `1 of ${QUESTS.length} done`,
      "Collection log": "2 items",
      Clan: "The Pax",
      "Profile with this name": "No",
    });
  });

  test("has the skills that are furthest from the hiscores", () => {
    const skills = SKILLS.map((name) => ({ name, xp: 13_034_431 }));
    const change = (name: string, xp: number) =>
      Object.assign(
        skills.find((skill) => skill.name === name)!,
        { xp },
      );
    change("Attack", 83);
    change("Magic", 5);
    // Unranked.
    change("Hunter", -1);
    change("Sailing", 0);
    skills.push({ name: "Overall", xp: 260_700_000 });
    expect(describeOne({ hiscores: { skills } })).toMatchObject({
      "Total level": "2,278 (hiscores at least 1,985)",
      "Total XP": "299,791,913 (hiscores 260,700,000)",
      Hiscores: "Known, with other XP",
      "Furthest off": "Magic 99 (hiscores 1)\nAttack 99 (hiscores 2)",
    });
  });

  test("leaves out skills we don't know", () => {
    const skills = { ...setTo99, "[x](https://evil.example)": 13_034_431 };
    expect(describeOne({ skills })).toEqual({
      ...describeOne(),
      "Set to exactly 99": "24 skills",
    });
  });

  test("never has an empty value, which Discord refuses", () => {
    expect(describeOne({ clan: { name: " " } }).Clan).toBe("None");
    expect(
      describeOne({ sameNameUpdatedAt: undefined })["Profile with this name"],
    ).toBe("Couldn't be looked up");
  });

  test.each([
    ["2026-12-31T11:30:00Z", "less than an hour ago"],
    ["2026-12-31T10:59:00Z", "1 hour ago"],
    ["2026-12-29T13:00:00Z", "47 hours ago"],
    ["2026-12-01T12:00:00Z", "30 days ago"],
  ])("says when the profile with the name changed: %s", (at, text) => {
    expect(
      describeOne({ sameNameUpdatedAt: new Date(at) })[
        "Profile with this name"
      ],
    ).toBe(`Yes, of another account, last updated ${text}`);
  });
});
