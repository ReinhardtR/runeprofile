import { assert, describe, it } from "@effect/vitest";

import { withDropName } from "./activity-names.ts";

const drop = (itemId: number) => ({
  type: "valuable_drop" as const,
  data: { itemId, value: 5_000_000 },
});

describe("the name of a drop", () => {
  it("is there inside and outside the collection log", () => {
    for (const [itemId, itemName] of [
      [22325, "Scythe of Vitur"],
      [11773, "Berserker ring (i)"],
    ] as const) {
      assert.deepStrictEqual(withDropName(drop(itemId)), {
        ...drop(itemId),
        itemName,
      });
    }
  });

  it("isn't there for unknown items and other activities", () => {
    for (const activity of [
      drop(999999),
      { type: "maxed" as const, data: {} },
    ]) {
      assert.deepStrictEqual(withDropName(activity), activity);
    }
  });
});
