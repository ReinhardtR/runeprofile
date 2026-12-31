import { assert, describe, it } from "@effect/vitest";

import { dropNameOf } from "./activity-names.ts";

const drop = (itemId: number) => ({
  type: "valuable_drop" as const,
  data: { itemId, value: 5_000_000 },
});

describe("the name of a drop", () => {
  it("is there inside and outside the collection log", () => {
    assert.deepStrictEqual(dropNameOf(drop(22325)), {
      itemName: "Scythe of Vitur",
    });
    assert.deepStrictEqual(dropNameOf(drop(11773)), {
      itemName: "Berserker ring (i)",
    });
  });

  it("isn't there for unknown items and other activities", () => {
    assert.deepStrictEqual(dropNameOf(drop(999999)), {});
    assert.deepStrictEqual(dropNameOf({ type: "maxed", data: {} }), {});
  });
});
