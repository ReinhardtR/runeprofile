import { assert, describe, it } from "@effect/vitest";

import { METRIC_NAMES } from "@runeprofile/runescape/history-metrics";
import { SKILLS } from "@runeprofile/runescape/skills";

import {
  gainedText,
  metricIcon,
  metricsText,
  ordinal,
  unitOf,
} from "./metrics.ts";

describe("what counts", () => {
  it("is said in a few words", () => {
    assert.strictEqual(metricsText(["Attack"]), "Attack");
    assert.strictEqual(metricsText(["Attack", "Magic"]), "Attack and Magic");
    assert.strictEqual(
      metricsText(["Zulrah", "Vorkath", "Nex"]),
      "Zulrah, Vorkath and Nex",
    );
    assert.strictEqual(
      metricsText(["Zulrah", "Vorkath", "Nex", "Yama"]),
      "Zulrah, Vorkath and 2 more",
    );
    assert.strictEqual(metricsText(SKILLS), "Overall");
  });

  it("is XP or kills", () => {
    assert.strictEqual(unitOf(["Attack"]), "XP");
    assert.strictEqual(unitOf(["Zulrah"]), "kills");
    assert.strictEqual(gainedText(6_400_000, ["Attack"]), "6.4M XP");
    assert.strictEqual(gainedText(1, ["Zulrah"]), "1 kill");
    assert.strictEqual(gainedText(0, ["Zulrah"]), "0 kills");
  });

  it("always has an icon", () => {
    const names = ["Overall", ...METRIC_NAMES.values()];
    assert.deepStrictEqual(
      names.filter((name) => metricIcon(name) === undefined),
      [],
    );
  });
});

it("says which place someone has", () => {
  assert.deepStrictEqual(
    [1, 2, 3, 4, 11, 12, 13, 21, 111, 113, 122].map(ordinal),
    [
      "1st",
      "2nd",
      "3rd",
      "4th",
      "11th",
      "12th",
      "13th",
      "21st",
      "111th",
      "113th",
      "122nd",
    ],
  );
});
