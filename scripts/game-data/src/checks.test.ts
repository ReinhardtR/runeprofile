import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer } from "effect";

import { checkLog } from "./collection-log/check-log.ts";
import { checkAchievements } from "./combat-achievements/check-achievements.ts";
import { checkQuests } from "./quests/check-quests.ts";
import { makeTestCheckout } from "./testing/checkout.ts";
import {
  findStruct,
  layerGame,
  layerGameDown,
  ourGame,
} from "./testing/game.ts";

const DATA = "packages/runescape/src";

const checks = [
  { name: "clog", check: checkLog },
  { name: "ca", check: checkAchievements },
  { name: "quests", check: checkQuests },
] as const;

describe("comparing our data with the game", () => {
  for (const { name, check } of checks) {
    it.effect(`${name}: writes nothing when nothing changed`, () =>
      Effect.gen(function* () {
        const checkout = yield* makeTestCheckout;
        yield* check({ isWriting: true }).pipe(
          Effect.provide(Layer.merge(checkout.layer, layerGame(ourGame()))),
        );
        assert.strictEqual(checkout.written.size, 0);
        assert.strictEqual(checkout.summaries.size, 0);
      }),
    );

    it.effect(`${name}: fails when the game can't be read`, () =>
      Effect.gen(function* () {
        const checkout = yield* makeTestCheckout;
        const error = yield* check({ isWriting: true }).pipe(
          Effect.provide(Layer.merge(checkout.layer, layerGameDown)),
          Effect.flip,
        );
        assert.include(error.message, "status 503");
        assert.strictEqual(checkout.written.size, 0);
        assert.strictEqual(checkout.summaries.size, 0);
      }),
    );

    it.effect(`${name}: fails when the game has none of it`, () =>
      Effect.gen(function* () {
        const checkout = yield* makeTestCheckout;
        const empty = { enums: new Map(), structs: new Map(), quests: [] };
        const error = yield* check({ isWriting: true }).pipe(
          Effect.provide(Layer.merge(checkout.layer, layerGame(empty))),
          Effect.flip,
        );
        assert.match(error.message, /^Game cache: /);
        assert.strictEqual(checkout.written.size, 0);
      }),
    );
  }

  it.effect("puts new items, pages and names in the collection log", () =>
    Effect.gen(function* () {
      const checkout = yield* makeTestCheckout;
      const game = ourGame();
      const zulrah = findStruct(game, "Zulrah");
      const items = game.enums.get(Number(zulrah.values.get(690)));
      if (!items) throw new Error("Zulrah has no items");
      game.enums.set(
        Number(zulrah.values.get(690)),
        new Map([...items, [items.size, 995]]),
      );
      findStruct(game, "Vorkath").set(689, "Vorkath the second");

      yield* checkLog({ isWriting: true }).pipe(
        Effect.provide(Layer.merge(checkout.layer, layerGame(game))),
      );

      const summary = checkout.summaries.get("clog") ?? "";
      assert.include(summary, "- **Zulrah** in tab *Bosses* (+1 item)");
      assert.include(summary, "- **Vorkath the second** in tab *Bosses*");
      assert.include(summary, "- **Vorkath** in tab *Bosses*");
      const text = checkout.written.get(`${DATA}/collection-log.ts`) ?? "";
      assert.include(text, `name: "Vorkath the second"`);
      assert.notInclude(text, `name: "Vorkath",`);
    }),
  );

  it.effect("puts changed tasks in the combat achievements", () =>
    Effect.gen(function* () {
      const checkout = yield* makeTestCheckout;
      const game = ourGame();
      findStruct(game, "Noxious Foe").set(1309, "Kill two.");

      yield* checkAchievements({ isWriting: true }).pipe(
        Effect.provide(Layer.merge(checkout.layer, layerGame(game))),
      );

      assert.include(
        checkout.summaries.get("ca"),
        "- `0` description: ~~Kill an Aberrant Spectre.~~ → Kill two.",
      );
      assert.include(
        checkout.written.get(`${DATA}/combat-achievements.ts`),
        "Kill two.",
      );
    }),
  );

  it.effect("puts new and changed quests in the list", () =>
    Effect.gen(function* () {
      const checkout = yield* makeTestCheckout;
      const game = ourGame();
      const [first, ...others] = game.quests;
      if (!first) throw new Error("no quests");
      const quests = [
        ...others,
        { ...first, columns: new Map(first.columns).set(17, 9) },
        {
          id: 9999,
          columns: new Map<number, string | number>([
            [2, "The New Quest"],
            [6, 2],
          ]),
        },
      ];

      yield* checkQuests({ isWriting: true }).pipe(
        Effect.provide(
          Layer.merge(checkout.layer, layerGame({ ...game, quests })),
        ),
      );

      const summary = checkout.summaries.get("quests") ?? "";
      assert.include(summary, "- `9999` **The New Quest** — 0 qp, EXPERIENCED");
      assert.include(summary, "→ 9");
      assert.include(
        checkout.written.get(`${DATA}/quests.ts`),
        `{ id: 9999, name: "The New Quest", points: 0, difficulty: QuestDifficulty.EXPERIENCED, type: QuestType.FREE },`,
      );
    }),
  );

  it.effect("refuses a difficulty we don't know", () =>
    Effect.gen(function* () {
      const checkout = yield* makeTestCheckout;
      const game = ourGame();
      const quests = game.quests.map(({ id, columns }) => ({
        id,
        columns: new Map(columns).set(6, 12),
      }));
      const error = yield* checkQuests({ isWriting: true }).pipe(
        Effect.provide(
          Layer.merge(checkout.layer, layerGame({ ...game, quests })),
        ),
        Effect.flip,
      );
      assert.include(error.message, "unknown difficulty 12");
    }),
  );
});
