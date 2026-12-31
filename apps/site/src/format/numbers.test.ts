import { assert, describe, it } from "@effect/vitest";

import { formatAmount, formatPersonalBest, withCommas } from "./numbers.ts";

describe("numbers", () => {
  it.each([
    [999, "999"],
    [9_512, "9,512"],
    [48_300, "48K"],
    [999_499, "999K"],
    [999_999, "1M"],
    [1_234_567, "1.2M"],
    [999_950_000, "1B"],
    [2_200_000_000, "2.2B"],
  ])("shortens %d", (n, text) => {
    assert.strictEqual(formatAmount(n), text);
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
