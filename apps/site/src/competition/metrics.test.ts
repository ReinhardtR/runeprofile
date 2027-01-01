import { assert, describe, it } from "@effect/vitest";

import { METRIC_NAMES } from "@runeprofile/runescape/history-metrics";
import { SKILLS } from "@runeprofile/runescape/skills";

import { metricIcon, metricsText, unitOf } from "./metrics.ts";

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
  });

  it("always has an icon", () => {
    const names = ["Overall", ...METRIC_NAMES.values()];
    assert.deepStrictEqual(
      names.filter((name) => metricIcon(name) === undefined),
      [],
    );
  });
});
