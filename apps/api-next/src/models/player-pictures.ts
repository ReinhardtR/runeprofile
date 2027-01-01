import { Array, Cause, Context, Effect, Layer, Option, Struct } from "effect";
import { type Headers, HttpServerResponse } from "effect/http";

import { encodePalettePng } from "@runeprofile/model-renderer/palette";
import {
  parseModel,
  renderScene,
} from "@runeprofile/model-renderer/rasterizer";

import { DEFAULT_MODEL } from "../discord/cards/draw.ts";
import { runInBackground } from "../platform/background.ts";
import { Bucket, type BucketError } from "../platform/bucket.ts";
import { playerKey } from "./models.ts";

/** Twice as large as the website shows them. */
const PICTURES = {
  face: { size: 68, cropTop: 0.27, headroomTop: 0.05 },
  portrait: { size: 116, cropTop: 0.34, headroomTop: 0.08 },
};
type Picture = keyof typeof PICTURES;
const COLORS = 64;

/**
 * Filed under the model it is drawn from: a new model never shows an old face,
 * and nobody finds the face of a model that is gone. Longer than any name, which
 * models are filed under. When a picture is drawn differently, or the default
 * player changes, the number has to change too.
 */
const keyOf = (picture: Picture, modelId: string) =>
  `player-pictures/2/${picture}/${modelId}`;

const DEFAULT_ID = "default";
/** Short, as they can send a model any moment. */
const DEFAULT_CONTROL = "public, max-age=60";

interface Drawn {
  readonly modelId: string;
  /** Nothing when the model can't be drawn. */
  readonly png: Option.Option<Uint8Array | ReadableStream>;
}

const drawPicture = Effect.fn("drawPicture")(function* (
  picture: Picture,
  model: Uint8Array,
) {
  const { size, cropTop, headroomTop } = PICTURES[picture];
  const parsed = yield* Effect.tryPromise(() => parseModel(model));
  const image = yield* Effect.try(() =>
    renderScene([{ model: parsed, yaw: 2.49 }], {
      width: size,
      height: size,
      cropTop,
      cropRef: "body",
      closeUp: true,
      headroomTop,
      fit: "height",
      centerOn: "head",
    }),
  );
  if (image.every((byte) => byte === 0)) return Option.none();
  return Option.some(
    yield* Effect.promise(() => encodePalettePng(image, size, size, COLORS)),
  );
});

/** Small pictures of players, drawn from the model they sent. */
export class PlayerPictures extends Context.Service<
  PlayerPictures,
  {
    /** Of the default player for who has no model, or one we can't draw. */
    readonly serve: (
      picture: Picture,
      username: string,
      headers: Headers.Headers,
    ) => Effect.Effect<HttpServerResponse.HttpServerResponse>;
    /** All of them, for a new model, so nobody who looks has to wait. */
    readonly drawAll: (username: string) => Effect.Effect<void>;
    /** Before their model is removed: only that says which ones are theirs. */
    readonly remove: (username: string) => Effect.Effect<void, BucketError>;
  }
>()("runeprofile/PlayerPictures") {
  static readonly layer = Layer.effect(
    PlayerPictures,
    Effect.gen(function* () {
      const bucket = yield* Bucket;

      const drawAndSave = Effect.fnUntraced(function* (
        picture: Picture,
        modelId: string,
        model: Uint8Array,
      ) {
        const png = yield* drawPicture(picture, model).pipe(
          Effect.catch((error) =>
            Effect.logWarning("A model can't be drawn", Cause.fail(error)).pipe(
              Effect.as(Option.none()),
            ),
          ),
        );
        yield* runInBackground(
          "Saving a picture of a player",
          bucket.put(keyOf(picture, modelId), {
            // Empty, so we don't try again each time.
            bytes: Option.getOrElse(png, () => new Uint8Array()),
            contentType: "image/png",
          }),
        );
        return { modelId, png } satisfies Drawn;
      });

      const draw = Effect.fn("PlayerPictures.draw")(function* (
        username: string,
        pictures: ReadonlyArray<Picture>,
      ) {
        const file = yield* bucket.get(playerKey(username));
        if (Option.isNone(file)) return [];
        const model = yield* Effect.promise(() => file.value.arrayBuffer());
        return yield* Effect.forEach(pictures, (picture) =>
          // Not of the model we heard of before: this can be a newer one.
          drawAndSave(picture, file.value.etag, new Uint8Array(model)),
        );
      });

      const find = Effect.fnUntraced(function* (
        picture: Picture,
        modelId: string,
      ) {
        const file = yield* bucket.get(keyOf(picture, modelId));
        return Option.map(file, ({ size, body }): Drawn => ({
          modelId,
          png: size === 0 ? Option.none() : Option.some(body),
        }));
      });

      const respond = Effect.fnUntraced(function* (
        picture: Picture,
        modelId: string,
        asked: Headers.Headers,
        drawIt: Effect.Effect<Option.Option<Drawn>>,
      ) {
        const headersOf = (modelId: string) => ({
          etag: `"${keyOf(picture, modelId)}"`,
          "content-type": "image/png",
        });
        const headers = headersOf(modelId);
        if (asked["if-none-match"]?.includes(headers.etag)) {
          return Option.some(
            HttpServerResponse.empty({ status: 304, headers }),
          );
        }
        const found = yield* find(picture, modelId);
        const drawn = Option.isSome(found) ? found : yield* drawIt;
        return Option.flatMap(drawn, ({ modelId, png }) =>
          Option.map(png, (body) =>
            HttpServerResponse.raw(body, { headers: headersOf(modelId) }),
          ),
        );
      });

      const serve = Effect.fn("PlayerPictures.serve")(function* (
        picture: Picture,
        username: string,
        asked: Headers.Headers,
      ) {
        const model = yield* bucket.head(playerKey(username));
        const own = Option.isSome(model)
          ? yield* respond(
              picture,
              model.value.etag,
              asked,
              Effect.map(draw(username, [picture]), Array.head),
            )
          : Option.none();
        if (Option.isSome(own)) return own.value;
        const byDefault = yield* respond(
          picture,
          DEFAULT_ID,
          asked,
          Effect.asSome(drawAndSave(picture, DEFAULT_ID, DEFAULT_MODEL)),
        );
        return HttpServerResponse.setHeader(
          Option.getOrThrow(byDefault),
          "cache-control",
          DEFAULT_CONTROL,
        );
      });

      const drawAll = (username: string) =>
        Effect.asVoid(draw(username, Struct.keys(PICTURES)));

      const remove = Effect.fn("PlayerPictures.remove")(function* (
        username: string,
      ) {
        const model = yield* bucket.head(playerKey(username));
        if (Option.isNone(model)) return;
        const { etag } = model.value;
        yield* bucket.remove([keyOf("face", etag), keyOf("portrait", etag)]);
      });

      return PlayerPictures.of({ serve, drawAll, remove });
    }),
  );
}
