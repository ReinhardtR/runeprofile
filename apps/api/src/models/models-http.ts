import { Effect, Option } from "effect";
import { HttpServerResponse } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import { FileNotFound } from "@runeprofile/contract/site/errors";

import { Api } from "../site/api.ts";
import { Models } from "./models.ts";
import { PlayerPictures } from "./player-pictures.ts";

export const ModelsHttp = HttpApiBuilder.group(
  Api,
  "models",
  Effect.fnUntraced(function* (handlers) {
    const models = yield* Models;
    const playerPictures = yield* PlayerPictures;
    return handlers.handleAll({
      player: Effect.fnUntraced(function* ({ params, request }) {
        const model = yield* models.servePlayer(
          params.username,
          request.headers,
        );
        return Option.isSome(model) ? model.value : yield* new FileNotFound();
      }),

      // Most players have no pet with them, so that is no error.
      pet: ({ params, request }) =>
        Effect.map(
          models.servePet(params.username, request.headers),
          Option.getOrElse(() => HttpServerResponse.empty({ status: 204 })),
        ),

      face: ({ params, request }) =>
        playerPictures.serve("face", params.username, request.headers),

      portrait: ({ params, request }) =>
        playerPictures.serve("portrait", params.username, request.headers),
    });
  }),
);
