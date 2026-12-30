import { Effect, Option } from "effect";
import { HttpServerResponse } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import { FileNotFound } from "@runeprofile/contract/site/Errors";

import { Api } from "../site/Api.ts";
import { Models } from "./Models.ts";

export const ModelsHttp = HttpApiBuilder.group(
  Api,
  "models",
  Effect.fnUntraced(function* (handlers) {
    const models = yield* Models;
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
    });
  }),
);
