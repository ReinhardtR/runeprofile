import { Cause, Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { FailedToUploadFile } from "@runeprofile/contract/site/errors";

import { runInBackground } from "../platform/background.ts";
import { readForm } from "../platform/forms.ts";
import { addAccountToLog, addToLog } from "../platform/request-log.ts";
import { Players } from "../players/players.ts";
import { Api } from "../site/api.ts";
import { ModelForm } from "./model-upload-api.ts";
import { Models } from "./models.ts";
import { PlayerPictures } from "./player-pictures.ts";
import { ShareImages } from "./share-images.ts";

const toFile = ({ name, bytes }: typeof ModelForm.Type.model) => ({
  bytes,
  contentType: name.endsWith(".glb") ? "model/gltf-binary" : "model/ply",
});

export const ModelUploadHttp = HttpApiBuilder.group(
  Api,
  "modelUpload",
  Effect.fnUntraced(function* (handlers) {
    const players = yield* Players;
    const models = yield* Models;
    const playerPictures = yield* PlayerPictures;
    const shareImages = yield* ShareImages;
    return handlers.handle(
      "upload",
      Effect.fnUntraced(function* ({ payload }) {
        const { accountId, model, petModel } = yield* readForm(
          payload,
          ModelForm,
        );
        yield* addAccountToLog(accountId);
        yield* addToLog({
          model_bytes: model.bytes.byteLength,
          pet_model_bytes: petModel?.bytes.byteLength ?? null,
        });

        const { username } = yield* players.get(accountId);
        yield* models
          .save(username, {
            player: toFile(model),
            pet: petModel ? toFile(petModel) : null,
          })
          .pipe(
            Effect.tapError((error) =>
              Effect.logError("Uploading a model failed", Cause.fail(error)),
            ),
            Effect.mapError(() => new FailedToUploadFile()),
          );
        yield* shareImages.purge(username);
        yield* runInBackground(
          "Drawing a player",
          playerPictures.drawAll(username),
        );
        return { message: "Model updated successfully" };
      }),
    );
  }),
);
