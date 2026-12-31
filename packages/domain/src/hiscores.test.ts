import { assert, describe, it } from "@effect/vitest";

import { type Hiscores, compareOwners, isOnHiscores } from "./hiscores.ts";
import type { Numbers } from "./progress.ts";

const hiscores = (xp: Numbers): Hiscores => ({
  skills: Object.entries(xp).map(([name, value]) => ({ name, xp: value })),
  activities: [],
});

const NAME = hiscores({
  Overall: 2_000_000,
  Attack: 1_000_000,
  Cooking: 1_000_000,
  Sailing: -1,
});
const OWNER = { Attack: 1_010_000, Cooking: 1_000_000, Sailing: 50 };

describe("the hiscores", () => {
  it("know someone who played on since the last time", () => {
    assert.isTrue(isOnHiscores(NAME, OWNER));
    assert.isTrue(isOnHiscores(NAME, { attack: 1_000_000, COOKING: 999_999 }));
    assert.isFalse(isOnHiscores(NAME, { Attack: 1_000_000 }));
  });

  it("say who a name isn't of", () => {
    assert.deepStrictEqual(
      compareOwners(NAME, OWNER, { Attack: 100_000, Cooking: 100_000 }),
      { claimantMatches: true, holderMismatches: true, holderHasMore: false },
    );
    assert.deepStrictEqual(
      compareOwners(NAME, OWNER, { Attack: 5_000_000, Cooking: 100_000 }),
      { claimantMatches: true, holderMismatches: true, holderHasMore: true },
    );
    assert.deepStrictEqual(compareOwners(NAME, {}, OWNER), {
      claimantMatches: false,
      holderMismatches: false,
      holderHasMore: false,
    });
  });

  it("say nothing without ranked skills", () => {
    const unranked = hiscores({ Overall: 0, Attack: -1 });
    assert.isNull(compareOwners(unranked, OWNER, {}));
    assert.isFalse(isOnHiscores(unranked, {}));
  });
});
