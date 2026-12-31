import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer, Option } from "effect";

import { GameCache } from "../cache/game-cache.ts";
import { makeTestCheckout } from "../testing/checkout.ts";
import { renderSheet } from "./sprite-sheets.ts";
import { updateSpriteIcons } from "./update-sprite-icons.ts";

const WEB = "apps/web/src/core/assets";
const CARDS = [
  "apps/api/src/internal/discord/cards",
  "apps/api-next/src/discord/cards",
];

const dot = { width: 1, height: 1, pixels: new Int32Array([-1]) };
const BOSSES = [
  "Obor chests opened",
  ...Array.from({ length: 70 }, (_, i) => `Boss ${i}`),
];
const layerSprites = (
  sprite: GameCache["Service"]["sprite"],
  bosses = BOSSES,
) =>
  Layer.mock(GameCache, {
    sprite,
    rows: () =>
      Effect.succeed(
        bosses.map((name, id) => ({
          id,
          columns: new Map<number, string | number>([
            [0, name],
            [1, 4000 + id],
          ]),
        })),
      ),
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
      for (const cards of CARDS) {
        assert.strictEqual(
          checkout.written.get(`${cards}/hiscore-icons.json`),
          checkout.written.get(`${WEB}/hiscore-icons.json`),
        );
      }
      const added = /Added: (.*)/.exec(summary)?.[1]?.split(", ") ?? [];
      assert.include(added, "Boss 69");
      assert.notInclude(added, "Obor chests opened");
    }),
  );

  it.effect("stops when the game's list of bosses is another table now", () =>
    Effect.gen(function* () {
      const checkout = yield* makeTestCheckout;
      const game = layerSprites(() => Effect.succeedSome(dot), ["Obor"]);
      const failure = yield* updateSpriteIcons().pipe(
        Effect.provide(Layer.merge(checkout.layer, game)),
        Effect.flip,
      );
      assert.include(failure.message, "Game cache");
      assert.strictEqual(checkout.written.size, 0);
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
