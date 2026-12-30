import { Effect, Schema, Stream } from "effect";
import { Multipart } from "effect/http";
import { HttpApiBuilder, HttpApiError } from "effect/http-api";

import {
  FailedToUploadFile,
  RequestTooLarge,
} from "@runeprofile/contract/site/errors";

import { Background } from "../platform/background.ts";
import { describeInvalid } from "../platform/failures.ts";
import { RequestLog } from "../platform/request-log.ts";
import { Players } from "../players/players.ts";
import { Api } from "../site/api.ts";
import { ModelFiles } from "./model-files.ts";
import { ModelForm } from "./model-upload-api.ts";
import { ShareImages } from "./share-images.ts";

const readPart = (
  part: Multipart.Part,
): Effect.Effect<readonly [string, unknown], Multipart.MultipartError> =>
  Multipart.isFile(part)
    ? Effect.map(part.contentEffect, (bytes) => [
        part.key,
        { name: part.name, bytes },
      ])
    : Effect.succeed([part.key, part.value]);

const readForm = Effect.fnUntraced(
  function* (parts: Stream.Stream<Multipart.Part, Multipart.MultipartError>) {
    const values = yield* parts.pipe(
      Stream.mapEffect(readPart),
      Stream.runCollect,
    );
    return Object.fromEntries(values);
  },
  Effect.catch(({ reason }) => {
    // Something else than a form misses everything.
    if (reason._tag === "Parse") return Effect.succeed({});
    return reason._tag === "InternalError"
      ? Effect.die(reason)
      : Effect.fail(new RequestTooLarge());
  }),
);

const toFile = ({ name, bytes }: typeof ModelForm.Type.model) => ({
  bytes,
  contentType: name.endsWith(".glb") ? "model/gltf-binary" : "model/ply",
});

export const ModelUploadHttp = HttpApiBuilder.group(
  Api,
  "modelUpload",
  Effect.fnUntraced(function* (handlers) {
    const players = yield* Players;
    const modelFiles = yield* ModelFiles;
    const shareImages = yield* ShareImages;
    return handlers.handle(
      "upload",
      Effect.fnUntraced(function* ({ payload }) {
        const form = yield* readForm(payload);
        const { accountId, model, petModel } =
          yield* Schema.decodeUnknownEffect(ModelForm)(form).pipe(
            (decoding) =>
              HttpApiError.HttpApiSchemaError.wrap("Payload", decoding),
            Effect.catch((error) =>
              Effect.flatMap(describeInvalid(error), Effect.fail),
            ),
          );
        const log = yield* RequestLog;
        yield* log.add({
          model_bytes: model.bytes.byteLength,
          pet_model_bytes: petModel?.bytes.byteLength ?? null,
        });

        const { username } = yield* players.get(accountId);
        yield* modelFiles
          .save(username, {
            player: toFile(model),
            pet: petModel ? toFile(petModel) : null,
          })
          .pipe(
            Effect.tapError((error) =>
              Effect.logError("Uploading a model failed", error),
            ),
            Effect.mapError(() => new FailedToUploadFile()),
          );
        const background = yield* Background;
        yield* background.run(
          "Purging a share image",
          shareImages.purge(username),
        );
        return { message: "Model updated successfully" };
      }),
    );
  }),
);
