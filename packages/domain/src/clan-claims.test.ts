import { assert, describe, it } from "@effect/vitest";
import { Schema } from "effect";

import { ENOUGH_MEMBERS, isNoWorse, isProven } from "./clan-claims.ts";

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

  it("is worse once more speaks against it, or less for it", () => {
    assert.isTrue(isNoWorse(PROVEN, PROVEN));
    assert.isTrue(isNoWorse({ ...PROVEN, agree: 100 }, PROVEN));
    for (const worse of [
      { isKnownPlayer: false },
      { agree: ENOUGH_MEMBERS - 1 },
      { disagree: 1 },
      { otherOwners: ["Example"] },
    ]) {
      const now = { ...PROVEN, ...worse };
      assert.isFalse(isNoWorse(now, PROVEN), JSON.stringify(worse));
      assert.isTrue(isNoWorse(PROVEN, now));
    }
  });

  it.prop(
    "that only just was proven stays so for as long as it is no worse",
    [
      Schema.Struct({
        isKnownPlayer: Schema.Boolean,
        agree: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 9 })),
        disagree: Schema.Int.check(
          Schema.isBetween({ minimum: 0, maximum: 2 }),
        ),
        otherOwners: Schema.Array(Schema.String).check(Schema.isMaxLength(1)),
      }),
    ],
    ([now]) => isNoWorse(now, PROVEN) === isProven(now),
  );
});
