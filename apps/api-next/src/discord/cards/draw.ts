import { Effect, Number, Result } from "effect";
import { Base64 } from "effect/encoding";

import {
  LOOKS_LEFT,
  encodePng,
  parseModel,
  renderScene,
} from "@runeprofile/model-renderer/rasterizer";

import type { Card } from "../discord-messages.ts";
import assets from "./card-assets.json";
import { altOf, cardContentOf, png } from "./card-content.ts";
import {
  CARD,
  CORNER_RADIUS,
  type CardDetails,
  layoutOf,
  sizeOf,
} from "./card-layout.ts";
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

/** How solid what a player carries is behind the text, and where that ends. */
const BEHIND_TEXT = { alpha: 0.57, until: 0.5, gone: 0.72 };

const alphaAcross = (x: number) => {
  const { alpha, until, gone } = BEHIND_TEXT;
  const passed = (x / CARD.width - until) / (gone - until);
  return alpha + (1 - alpha) * Number.clamp(passed, { minimum: 0, maximum: 1 });
};

/** Cutting the round corners here is much faster than letting resvg do it. */
const alphaInCorner = (x: number, y: number, height: number) => {
  const inX = CORNER_RADIUS - Math.min(x + 0.5, CARD.width - x - 0.5);
  const inY = CORNER_RADIUS - Math.min(y + 0.5, height - y - 0.5);
  if (inX <= 0 || inY <= 0) return 1;
  return Number.clamp(CORNER_RADIUS + 0.5 - Math.hypot(inX, inY), {
    minimum: 0,
    maximum: 1,
  });
};

/**
 * The player's model with the head on the right, as large as the card: weapons
 * go on behind the text. A higher card shows more of it, and not larger.
 */
export const drawPortrait = Effect.fn("drawPortrait")(function* (
  model: Uint8Array,
  height: number,
) {
  const parsed = yield* Effect.promise(() => parseModel(model));
  const scene = renderScene([{ model: parsed, yaw: LOOKS_LEFT }], {
    width: CARD.width,
    height,
    cropTop: 0.32 * (208 / 240) * (height / CARD.height),
    cropRef: "body",
    headroomTop: 0.03,
    fit: "height",
    centerOn: "head",
    anchorX: 600 / 720,
  });
  for (let x = 0; x < CARD.width; x++) {
    const across = alphaAcross(x);
    for (let y = 0; y < height; y++) {
      const at = (y * CARD.width + x) * 4 + 3;
      scene[at] = (scene[at] ?? 0) * across * alphaInCorner(x, y, height);
    }
  }
  const image = yield* Effect.promise(() =>
    encodePng(scene, CARD.width, height),
  );
  return png(Base64.encode(image));
});

export const drawCard = Effect.fn("drawCard")(function* (card: CardDetails) {
  const { renderPng } = yield* renderer;
  const content = cardContentOf(card.topic);
  const size = sizeOf(content);
  const html = layoutOf(card, content, yield* card.portrait(size.height));
  const image = yield* Effect.promise(() =>
    renderPng(html, { ...size, fonts: FONTS }),
  );
  return { png: image, alt: altOf(card.username, content) } satisfies Card;
});
