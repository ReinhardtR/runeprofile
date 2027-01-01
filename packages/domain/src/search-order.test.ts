import { assert, it } from "@effect/vitest";

import { inSearchOrder } from "./search-order.ts";

it("shows the exact name first, and then who supports us", () => {
  const found = [
    { name: "Ex", isSupporter: false },
    { name: "Ex A", isSupporter: false },
    { name: "Ex B", isSupporter: true },
    { name: "Ex C", isSupporter: false },
    { name: "Ex D", isSupporter: true },
  ];
  const search = (typed: string) =>
    inSearchOrder(found, typed, (item) => item).map(({ name }) => name);
  assert.deepStrictEqual(search("e"), ["Ex B", "Ex D", "Ex", "Ex A", "Ex C"]);
  assert.deepStrictEqual(search("eX "), ["Ex", "Ex B", "Ex D", "Ex A", "Ex C"]);
});
