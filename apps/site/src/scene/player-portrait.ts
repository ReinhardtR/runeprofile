import { Effect, Option, Schema } from "effect";
import { Mount } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Models } from "../api/models.ts";
import { observeSize } from "../browser/observe.ts";

const PortraitArgs = Schema.Struct({
  /** Null for the default character. */
  username: Schema.NullOr(Schema.String),
  /** The part of the body that is shown, from the top of the head down. */
  cropTop: Schema.Finite,
  /** In radians. Without it they face right, as in the activity cards. */
  yaw: Schema.optional(Schema.Finite),
  /** The part above the head, for hats and weapons. */
  headroomTop: Schema.optional(Schema.Finite),
});
type PortraitArgs = typeof PortraitArgs.Type;

const CHATHEAD_YAW = 2.49;
const MAX_PIXEL_RATIO = 2;

const loadBytes = Effect.fnUntraced(function* (username: string | null) {
  const models = yield* Models;
  if (!username) return yield* models.fallback;
  return yield* models.player(username).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () => models.fallback,
        onSome: Effect.succeed,
      }),
    ),
    Effect.catch(() => models.fallback),
  );
});

const drawPortrait = Effect.fnUntraced(function* (
  canvas: HTMLCanvasElement,
  args: PortraitArgs,
) {
  const { username, cropTop, yaw = CHATHEAD_YAW, headroomTop = 0.08 } = args;
  const [bytes, { parseModel, renderScene }] = yield* Effect.all(
    [
      loadBytes(username),
      Effect.tryPromise(() => import("@runeprofile/model-renderer/rasterizer")),
    ],
    { concurrency: "unbounded" },
  );
  const model = yield* Effect.try(() => parseModel(bytes));
  const shown = { width: 0, height: 0 };
  yield* observeSize(canvas, () => {
    const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
    const width = Math.round(canvas.clientWidth * ratio);
    const height = Math.round(canvas.clientHeight * ratio);
    if (!width || !height) return;
    if (width === shown.width && height === shown.height) return;
    const rgba = renderScene([{ model, yaw }], {
      width,
      height,
      cropTop,
      cropRef: "body",
      headroomTop,
      fit: "height",
      centerOn: "head",
      anchorX: 0.5,
      supersample: ratio >= MAX_PIXEL_RATIO ? 1 : 2,
    });
    Object.assign(shown, { width, height });
    Object.assign(canvas, { width, height });
    canvas
      .getContext("2d")
      ?.putImageData(
        new ImageData(new Uint8ClampedArray(rgba), width, height),
        0,
        0,
      );
    canvas.dataset.loaded = "";
  });
});

export const DrawPortrait = Mount.make(
  "DrawPortrait",
  { args: PortraitArgs },
  (canvas: HTMLCanvasElement, args) =>
    drawPortrait(canvas, args).pipe(
      Effect.catchCause((cause) =>
        Effect.logWarning("Showing no portrait", cause),
      ),
      Effect.andThen(Effect.never),
    ),
);

/**
 * A still picture of a player's model, framed like the activity cards in
 * Discord. Drawn without WebGL, since a page can only have a few of those.
 * Fills its container, which has to be positioned.
 */
export const PlayerPortrait = <M>(h: Html.H<M>, options: PortraitArgs) =>
  h.canvas
    .class(
      "absolute inset-0 size-full opacity-0 transition-opacity duration-500 data-loaded:opacity-100",
    )
    .onMount(DrawPortrait(options));
