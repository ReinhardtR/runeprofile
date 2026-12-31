import { assert, it } from "@effect/vitest";

import { Timestamp } from "../api/timestamp.ts";
import { shownItems } from "./shown-items.ts";

const [WHIP, PICKAXE, TASSETS, WRITING] = [4151, 11920, 11834, 21680];

/** As the API gives them: newest first, and the last two came together. */
const items = [
  { id: WHIP, quantity: 1, loggedAt: "2026-03-01 00:00:00" },
  { id: WRITING, quantity: 5, loggedAt: "2026-02-01 00:00:00" },
  { id: PICKAXE, quantity: 1, loggedAt: "2026-01-01 00:00:00" },
  { id: TASSETS, quantity: 9, loggedAt: "2026-01-01 00:00:00" },
].map((item) => ({ ...item, loggedAt: Timestamp.make(item.loggedAt) }));

const orderOf = (sort?: Parameters<typeof shownItems>[1]["sort"]) =>
  shownItems(items, { sort }).items.map(({ id }) => id);

it("puts items in the order that was picked", () => {
  assert.deepStrictEqual(orderOf(), [WHIP, WRITING, PICKAXE, TASSETS]);
  assert.deepStrictEqual(orderOf("oldest"), [TASSETS, PICKAXE, WRITING, WHIP]);
  assert.deepStrictEqual(orderOf("name"), [WHIP, TASSETS, PICKAXE, WRITING]);
  assert.deepStrictEqual(orderOf("id"), [WHIP, TASSETS, PICKAXE, WRITING]);
  assert.deepStrictEqual(orderOf("quantity"), [
    TASSETS,
    WRITING,
    WHIP,
    PICKAXE,
  ]);
});
