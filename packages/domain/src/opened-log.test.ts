import { assert, describe, it } from "@effect/vitest";

import { isLogOpened } from "./opened-log.ts";

describe("a log is opened for the first time", () => {
  it.each([
    [0, 10, false],
    [0, 11, true],
    [9, 11, true],
    [10, 11, false],
  ])("with %d items before and %d new: %s", (itemsBefore, newItems, is) => {
    assert.strictEqual(isLogOpened({ itemsBefore, newItems }), is);
  });
});
