import { assert, describe, it } from "@effect/vitest";

import { ENOUGH_MEMBERS, isProven } from "./clan-claims.ts";

const PROVEN = {
  isKnownPlayer: true,
  agree: ENOUGH_MEMBERS,
  disagree: 0,
  otherOwners: [],
};

describe("a claim", () => {
  it("is proven by enough members, when nobody disagrees", () => {
    assert.isTrue(isProven(PROVEN));
    assert.isFalse(isProven({ ...PROVEN, agree: ENOUGH_MEMBERS - 1 }));
    assert.isFalse(isProven({ ...PROVEN, agree: 100, disagree: 1 }));
    assert.isFalse(isProven({ ...PROVEN, isKnownPlayer: false }));
    assert.isFalse(isProven({ ...PROVEN, otherOwners: ["Example"] }));
  });
});
