import { Cause, Context, Effect, Layer, Option } from "effect";
import { type Headers, HttpServerResponse } from "effect/http";

import {
  encodePalettePng,
  parseModel,
  renderScene,
} from "@runeprofile/model-renderer/rasterizer";

import { DEFAULT_MODEL } from "../discord/cards/draw.ts";
import { runInBackground } from "../platform/background.ts";
import { Bucket } from "../platform/bucket.ts";
import { playerKey } from "./models.ts";

/** Twice as large as the website shows it. */
const FACE = {
  width: 68,
  height: 68,
  cropTop: 0.27,
  cropRef: "body",
  headroomTop: 0.05,
  fit: "height",
  centerOn: "head",
} as const;
const COLORS = 64;

/**
 * Filed under the model it is drawn from: a new model never shows an old face,
 * and nobody finds the face of a model that is gone. Longer than any name, which
 * models are filed under. When faces are drawn differently, or the default
 * player changes, the number has to change too.
 */
const keyOf = (modelId: string) => `player-pictures/1/face/${modelId}`;

const DEFAULT_ID = "default";
/** Short, as they can send a model any moment. */
const DEFAULT_CONTROL = "public, max-age=60";

interface Face {
  readonly modelId: string;
  /** Nothing when the model can't be drawn. */
  readonly png: Option.Option<Uint8Array | ReadableStream>;
}

const drawFace = Effect.fn("drawFace")(function* (model: Uint8Array) {
  const image = yield* Effect.try(() =>
    renderScene([{ model: parseModel(model), yaw: 2.49 }], FACE),
  );
  if (image.every((byte) => byte === 0)) return Option.none();
  return Option.some(
    yield* Effect.promise(() =>
      encodePalettePng(image, FACE.width, FACE.height, COLORS),
    ),
  );
});

/** Small pictures of players, drawn from the model they sent. */
export class PlayerPictures extends Context.Service<
  PlayerPictures,
  {
    /** Of the default player for who has no model, or one we can't draw. */
    readonly serve: (
      username: string,
      headers: Headers.Headers,
    ) => Effect.Effect<HttpServerResponse.HttpServerResponse>;
    /** For a new model, so nobody who looks has to wait for it. */
    readonly draw: (username: string) => Effect.Effect<unknown>;
  }
>()("runeprofile/PlayerPictures") {
  static readonly layer = Layer.effect(
    PlayerPictures,
    Effect.gen(function* () {
      const bucket = yield* Bucket;

      const drawAndSave = Effect.fnUntraced(function* (
        modelId: string,
        model: Uint8Array,
      ) {
        const png = yield* drawFace(model).pipe(
          Effect.catch((error) =>
            Effect.logWarning("A model can't be drawn", Cause.fail(error)).pipe(
              Effect.as(Option.none()),
            ),
          ),
        );
        yield* runInBackground(
          "Saving a face",
          bucket.put(keyOf(modelId), {
            // Empty, so we don't try again each time.
            bytes: Option.getOrElse(png, () => new Uint8Array()),
            contentType: "image/png",
          }),
        );
        return { modelId, png } satisfies Face;
      });

      const draw = Effect.fn("PlayerPictures.draw")(function* (
        username: string,
      ) {
        const file = yield* bucket.get(playerKey(username));
        if (Option.isNone(file)) return Option.none();
        const model = yield* Effect.promise(() => file.value.arrayBuffer());
        // Not of the model we heard of before: this can be a newer one.
        return Option.some(
          yield* drawAndSave(file.value.etag, new Uint8Array(model)),
        );
      });

      const find = Effect.fnUntraced(function* (modelId: string) {
        const file = yield* bucket.get(keyOf(modelId));
        return Option.map(file, ({ size, body }): Face => ({
          modelId,
          png: size === 0 ? Option.none() : Option.some(body),
        }));
      });

      const respond = Effect.fnUntraced(function* (
        modelId: string,
        asked: Headers.Headers,
        drawIt: Effect.Effect<Option.Option<Face>>,
      ) {
        const headersOf = (modelId: string) => ({
          etag: `"${keyOf(modelId)}"`,
          "content-type": "image/png",
        });
        const headers = headersOf(modelId);
        if (asked["if-none-match"]?.includes(headers.etag)) {
          return Option.some(
            HttpServerResponse.empty({ status: 304, headers }),
          );
        }
        const found = yield* find(modelId);
        const face = Option.isSome(found) ? found : yield* drawIt;
        return Option.flatMap(face, ({ modelId, png }) =>
          Option.map(png, (body) =>
            HttpServerResponse.raw(body, { headers: headersOf(modelId) }),
          ),
        );
      });

      const serve = Effect.fn("PlayerPictures.serve")(function* (
        username: string,
        asked: Headers.Headers,
      ) {
        const model = yield* bucket.head(playerKey(username));
        const own = Option.isSome(model)
          ? yield* respond(model.value.etag, asked, draw(username))
          : Option.none();
        if (Option.isSome(own)) return own.value;
        const byDefault = yield* respond(
          DEFAULT_ID,
          asked,
          Effect.asSome(drawAndSave(DEFAULT_ID, DEFAULT_MODEL)),
        );
        return HttpServerResponse.setHeader(
          Option.getOrThrow(byDefault),
          "cache-control",
          DEFAULT_CONTROL,
        );
      });

      return PlayerPictures.of({ serve, draw });
    }),
  );
}
