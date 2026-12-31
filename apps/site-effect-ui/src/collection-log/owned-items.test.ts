import { assert, describe, it } from "@effect/vitest";

import { findPage, ownedItems } from "./owned-items.ts";

const item = (id: number, createdAt: string, quantity = 1) => ({
  id,
  name: `Item ${id}`,
  quantity,
  createdAt,
});

const syncOf = (size: number, createdAt: string, firstId = 1) =>
  Array.from({ length: size }, (_, index) => item(firstId + index, createdAt));

describe("ownedItems", () => {
  it("leaves out items the player doesn't have", () => {
    const owned = ownedItems([item(1, "2026-01-01", 0), item(2, "2026-01-01")]);
    assert.deepStrictEqual(Array.from(owned.keys()), [2]);
  });

  it("knows when an item was obtained", () => {
    const owned = ownedItems([item(1, "2026-01-01")]);
    assert.strictEqual(owned.get(1)?.obtainedAt, "2026-01-01");
  });

  it("gives no date for a log that was imported at once", () => {
    const owned = ownedItems([
      ...syncOf(11, "2026-01-01"),
      item(100, "2026-01-02"),
    ]);
    assert.isUndefined(owned.get(1)?.obtainedAt);
    assert.strictEqual(owned.get(100)?.obtainedAt, "2026-01-02");
  });

  it("keeps the dates of a big sync by a player who had items before", () => {
    const owned = ownedItems([
      ...syncOf(10, "2026-01-01"),
      ...syncOf(11, "2026-01-02", 50),
    ]);
    assert.strictEqual(owned.get(50)?.obtainedAt, "2026-01-02");
  });
});

describe("findPage", () => {
  it("opens a player's own page when a link has an unknown one", () => {
    assert.strictEqual(findPage("nope", "zulrah")?.page.name, "Zulrah");
    assert.strictEqual(findPage("ZULRAH", "vorkath")?.page.name, "Zulrah");
  });
});
