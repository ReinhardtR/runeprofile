import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";

import {
  COUNT_ONCE_COLLECTION_LOG_ITEM_IDS,
  UNCAPPED_COLLECTION_LOG_ITEM_IDS,
} from "@runeprofile/runescape/collection-log-quantity-caps";

import { makeTestCheckout } from "../testing/checkout.ts";
import { deriveCaps, renderCaps } from "./quantity-caps.ts";

const count = (item: number, holders: number, most: number, above: number) => ({
  item,
  holders,
  max_quantity: most,
  above_default_cap: above,
});

describe("deriveCaps", () => {
  it("doesn't trust one account, or a few", () => {
    const caps = deriveCaps([
      count(9, 500, 9000, 2),
      count(4, 500, 9000, 1),
      count(3, 100, 1, 0),
      count(2, 99, 1, 0),
    ]);
    assert.deepStrictEqual(caps, { uncapped: [9], countOnce: [3] });
  });

  it("names the items it lists", () => {
    const text = renderCaps({ uncapped: [6522], countOnce: [4151] });
    assert.include(text, "  6522, // Toktz-xil-ul");
    assert.include(text, "  4151, // Abyssal whip");
  });

  it.effect("writes the file as we have it", () =>
    Effect.gen(function* () {
      const checkout = yield* makeTestCheckout;
      assert.strictEqual(
        renderCaps({
          uncapped: UNCAPPED_COLLECTION_LOG_ITEM_IDS,
          countOnce: COUNT_ONCE_COLLECTION_LOG_ITEM_IDS,
        }),
        yield* checkout.read(
          "packages/runescape/src/collection-log-quantity-caps.ts",
        ),
      );
    }),
  );
});
