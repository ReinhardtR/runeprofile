import { Console, Effect, Option } from "effect";

import { GameCache } from "../cache/game-cache.ts";
import { SourceError } from "../platform/source-error.ts";
import { encodePng } from "./png.ts";
import { createPalette, createTexture } from "./render/colors.ts";
import { drawItem, findModels } from "./render/item-icon.ts";
import { linkItems } from "./render/items.ts";
import { type Model, readModel } from "./render/model.ts";

/** Lower is brighter. RuneLite's own tools use this too. */
const BRIGHTNESS = 0.6;
/** Enough to show the largest stack of an item. */
const QUANTITY = 10_000;
const QUANTITIES: ReadonlyMap<number, number> = new Map([
  [31235, 1], // Gryphon feather
]);

const drawing = <A>(what: string, draw: () => A) =>
  Effect.try({
    try: draw,
    catch: (cause) =>
      new SourceError({
        source: "Game cache",
        problem: `can't draw ${what}: ${String(cause)}`,
        cause,
      }),
  });

/** A PNG for every item with a name. */
export const drawItemIcons = Effect.fn("drawItemIcons")(function* () {
  const cache = yield* GameCache;
  const unlinked = yield* cache.items;
  const sprites = yield* cache.textures;
  const items = yield* drawing("items", () => linkItems(unlinked));
  const textures = yield* drawing(
    "textures",
    () =>
      new Map(
        [...sprites].map(([id, sprite]) => [
          id,
          createTexture(sprite, BRIGHTNESS),
        ]),
      ),
  );
  const models = new Map<number, Model>();
  const artwork = {
    items,
    models,
    textures,
    palette: createPalette(BRIGHTNESS),
  };

  const drawIcon = Effect.fnUntraced(function* (id: number) {
    const quantity = QUANTITIES.get(id) ?? QUANTITY;
    const needed = yield* drawing(`item ${id}`, () =>
      findModels(items, id, quantity),
    );
    for (const model of needed) {
      if (models.has(model)) continue;
      const bytes = yield* cache.model(model);
      if (Option.isNone(bytes)) continue;
      models.set(
        model,
        yield* drawing(`model ${model}`, () => readModel(bytes.value)),
      );
    }
    return yield* drawing(`item ${id}`, () =>
      encodePng(drawItem(artwork, id, quantity)),
    );
  });

  const named = [...items.values()].filter(
    ({ name }) => name !== null && name.toLowerCase() !== "null",
  );
  yield* Console.log(`Drawing ${named.length} items...`);
  const [icons, failed] = yield* Effect.partition(named, ({ id }) =>
    drawIcon(id).pipe(
      Effect.map((png) => [id, png] as const),
      Effect.mapError((error) => ({ id, error })),
    ),
  );
  if (failed.length > 0) {
    yield* Console.error(`Failed to draw ${failed.length} items:`);
    for (const { error } of failed) yield* Console.error(`  ${error.message}`);
  }
  if (icons.length === 0) {
    return yield* new SourceError({
      source: "Game cache",
      problem: "no icons drawn, is this a valid cache?",
    });
  }
  return new Map(icons);
});
