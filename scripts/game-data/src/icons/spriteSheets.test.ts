import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer, Option } from "effect";

import { GameCache } from "../cache/GameCache.ts";
import { makeTestCheckout } from "../testing/checkout.ts";
import { renderSheet } from "./spriteSheets.ts";
import { updateSpriteIcons } from "./updateSpriteIcons.ts";

const WEB = "apps/web/src/core/assets";
const CARDS = "apps/api/src/internal/discord/cards";

const dot = { width: 1, height: 1, pixels: new Int32Array([-1]) };
const layerSprites = (sprite: GameCache["Service"]["sprite"]) =>
  Layer.mock(GameCache, {
    sprite,
    enum: () => Effect.succeedSome(new Map([[1, 100]])),
  });

describe("updateSpriteIcons", () => {
  it.effect("redraws every copy, and says what changed", () =>
    Effect.gen(function* () {
      const checkout = yield* makeTestCheckout;
      // Attack has sprite 197.
      const game = layerSprites((id) =>
        Effect.succeed(id === 197 ? Option.none() : Option.some(dot)),
      );
      yield* updateSpriteIcons().pipe(
        Effect.provide(Layer.merge(checkout.layer, game)),
      );
      const summary = checkout.summaries.get("sprite-icons") ?? "";
      assert.include(summary, "### Hiscore icons\n");
      assert.include(summary, "- Changed: Overall, Defence");
      assert.include(summary, "- Removed: Attack");
      assert.isDefined(checkout.written.get(`${WEB}/hiscore-icons.json`));
      assert.strictEqual(
        checkout.written.get(`${CARDS}/hiscore-icons.json`),
        checkout.written.get(`${WEB}/hiscore-icons.json`),
      );
    }),
  );
});

describe("renderSheet", () => {
  it("escapes what Java's Gson does", () => {
    assert.strictEqual(
      renderSheet(new Map([["Calvar'ion", "aa=="]])),
      String.raw`{"Calvar\u0027ion":"aa\u003d\u003d"}`,
    );
  });
});
