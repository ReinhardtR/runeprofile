import { assert, describe, it } from "@effect/vitest";
import { Schema } from "effect";

import { StoredCosmetics, perksOf } from "./Perks.ts";

const cosmetics = { nameEffect: "gold" } as const;

describe("perksOf", () => {
  it("shows nothing without active support", () => {
    assert.isNull(perksOf(null));
    assert.isNull(
      perksOf({ cosmetics, isEarlySupporter: false, patreonTier: null }),
    );
  });

  it("keeps the early supporter badge when they also support on Patreon", () => {
    assert.strictEqual(
      perksOf({ cosmetics, isEarlySupporter: true, patreonTier: "clan" })
        ?.badge,
      "early-supporter",
    );
  });
});

describe("StoredCosmetics", () => {
  it("drops a choice that no longer exists and keeps the rest", () => {
    assert.deepStrictEqual(
      Schema.decodeUnknownSync(StoredCosmetics)({
        ...cosmetics,
        backdrop: "gone",
      }),
      cosmetics,
    );
  });
});
