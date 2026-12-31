import { assert, describe, it } from "@effect/vitest";

import type { ClanActivity } from "@runeprofile/contract/site/clans";

import { dayEntries } from "./day-entries.ts";

const DRAGON_CLAWS = 13652;
const ORPHAN = 13262;

const moment = {
  createdAt: "2026-12-30T12:00:00Z",
  account: {
    username: "Example",
    accountType: { id: 0, key: "normal", name: "Normal" },
    clanRank: 126,
    clanIcon: 126,
    perks: null,
  },
} as const;

const slot = (id: string, itemId: number): ClanActivity => ({
  ...moment,
  id,
  type: "new_item_obtained",
  data: { itemId },
});

const drop = (id: string, itemId: number, value: number): ClanActivity => ({
  ...moment,
  id,
  type: "valuable_drop",
  data: { itemId, value },
});

const pet = (id: string, itemId: number): ClanActivity => ({
  ...moment,
  id,
  type: "pet_obtained",
  data: { itemId, count: 1 },
});

describe("what a member did on a day", () => {
  it("shows the drop that filled a slot once, with its value", () => {
    const entries = dayEntries([
      drop("second", DRAGON_CLAWS, 50_000_000),
      drop("first", DRAGON_CLAWS, 48_000_000),
      slot("slot", DRAGON_CLAWS),
    ]);
    assert.deepStrictEqual(
      entries.map((entry) => entry.activity.id).toSorted(),
      ["second", "slot"],
    );
    const story = entries.find((entry) => entry.activity.id === "slot")?.story;
    assert.strictEqual(story?.label, "48M");
  });

  it("shows a first pet as the pet, not as a slot", () => {
    assert.deepStrictEqual(
      dayEntries([pet("pet", ORPHAN), slot("slot", ORPHAN)]).map(
        (entry) => entry.activity.id,
      ),
      ["pet"],
    );
  });
});
