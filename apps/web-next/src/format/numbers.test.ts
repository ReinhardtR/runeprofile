import { assert, describe, it } from "@effect/vitest";

import { abbreviated, formatPersonalBest, withCommas } from "./numbers.ts";

describe("numbers", () => {
  it.each([
    [999, "999"],
    [1_500, "1.5K"],
    [1_234_567, "1.2M"],
    [2_200_000_000, "2.2B"],
  ])("abbreviates %d", (n, text) => {
    assert.strictEqual(abbreviated(n), text);
  });

  it("puts commas between thousands", () => {
    assert.strictEqual(withCommas(23_308_413), "23,308,413");
  });

  it.each([
    [48.6, "0:48.60"],
    [61, "1:01"],
    [3_849, "1:04:09"],
  ])("shows %d seconds as a time", (seconds, text) => {
    assert.strictEqual(formatPersonalBest(seconds), text);
  });
});
