import { assert, describe, it } from "@effect/vitest";

import { itemLabelOf, linkTo } from "./activity-links.ts";

const TWISTED_BOW = 20997;

describe("the name of an item", () => {
  it("is there for charged and upgraded gear, which nobody can trade", () => {
    assert.strictEqual(itemLabelOf(22325), "Scythe of Vitur");
    assert.strictEqual(itemLabelOf(11773), "Berserker ring (i)");
    assert.strictEqual(itemLabelOf(22550), "Craw's bow");
  });

  it("is its id when we don't know it", () => {
    assert.strictEqual(itemLabelOf(999_999), "Unknown Item (999999)");
  });
});

describe("the link", () => {
  it("goes to the page of the collection log that has the item", () => {
    const drop = { itemId: TWISTED_BOW, value: 1 };
    assert.strictEqual(
      linkTo("Example Name", { type: "valuable_drop", data: drop }),
      "https://runeprofile.com/Example%20Name?page=chambers%20of%20xeric",
    );
  });

  it("goes to the profile for what isn't in there", () => {
    assert.strictEqual(
      linkTo("Example", {
        type: "valuable_drop",
        data: { itemId: 999_999, value: 1 },
      }),
      "https://runeprofile.com/Example",
    );
  });

  it("goes to the whole log, or all skills, for many at once", () => {
    assert.strictEqual(
      linkTo("Example", { type: "many_items", activities: [] }),
      "https://runeprofile.com/Example",
    );
    assert.strictEqual(
      linkTo("Example", { type: "many_levels", activities: [] }),
      "https://runeprofile.com/Example?tab=skills",
    );
  });

  it("goes to the tier of a combat achievement", () => {
    const linkOf = (taskIndex: number) =>
      linkTo("Example", {
        type: "combat_achievement_task_completed",
        data: { taskIndex },
      });
    assert.strictEqual(
      linkOf(0),
      "https://runeprofile.com/Example?tab=cas&ca-tier=1",
    );
    assert.strictEqual(
      linkOf(99_999),
      "https://runeprofile.com/Example?tab=cas",
    );
  });
});
