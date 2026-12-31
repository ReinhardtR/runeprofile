import { Effect, Result } from "effect";
import { Base64 } from "effect/encoding";

import {
  encodePng,
  parseModel,
  renderScene,
} from "@runeprofile/model-renderer/rasterizer";

import type { Card } from "../discord-messages.ts";
import assets from "./card-assets.json";
import { cardContentOf, png } from "./card-content.ts";
import { CARD, type CardDetails, layoutOf } from "./card-layout.ts";
import { FONTS } from "./fonts.ts";

/**
 * Not before the first card: it is a lot of code, and most requests need none.
 * Only this part, as loading Effect like this makes the Worker start slower.
 */
const renderer = Effect.promise(() => import("@runeprofile/image-renderer"));

/** For players who never synced one. */
export const DEFAULT_MODEL = Result.getOrThrow(
  Base64.decode(assets.defaultPlayerModel),
);

/**
 * The player's model with the head on the left, as large as the card: weapons
 * go on behind the text.
 */
export const drawPortrait = Effect.fn("drawPortrait")(function* (
  model: Uint8Array,
) {
  const scene = renderScene([{ model: parseModel(model), yaw: 2.49 }], {
    ...CARD,
    cropTop: 0.32 * (208 / 240),
    cropRef: "body",
    headroomTop: 0.03,
    fit: "height",
    centerOn: "head",
    anchorX: 120 / 720,
    // Discord makes it smaller, which smooths the edges too.
    supersample: 1,
  });
  const image = yield* Effect.promise(() =>
    encodePng(scene, CARD.width, CARD.height),
  );
  return png(Base64.encode(image));
});

export const drawCard = Effect.fn("drawCard")(function* (card: CardDetails) {
  const { renderPng } = yield* renderer;
  const image = yield* Effect.promise(() =>
    renderPng(layoutOf(card), { ...CARD, fonts: FONTS }),
  );
  return {
    png: image,
    alt: `${card.username} ${cardContentOf(card.activity).verb}`,
  } satisfies Card;
});
