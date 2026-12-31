import { Effect, Schema } from "effect";
import {
  HttpClient,
  type HttpClientError,
  HttpClientRequest,
  HttpClientResponse,
} from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import { Api } from "../api/api.ts";
import { notDone } from "../api/not-done.ts";
import { Env } from "../platform/env.ts";
import { CardPreview, Simulation } from "./simulator-api.ts";

const Sent = Schema.Struct({ sent: Schema.Finite });
const Refusal = Schema.Struct({ message: Schema.String });

/** In the words of the API, if it gave any. */
const whyNot = (
  error: HttpClientError.HttpClientError | Schema.SchemaError,
) => {
  if (error._tag === "SchemaError") {
    return Effect.succeed("The API gave an answer that we can't use.");
  }
  if (error.response === undefined) {
    return Effect.succeed("The API can't be reached.");
  }
  const { response } = error;
  return HttpClientResponse.schemaBodyJson(Refusal)(response).pipe(
    Effect.match({
      onSuccess: ({ message }) => message,
      onFailure: () =>
        `The API gave an answer that we can't use (${response.status}).`,
    }),
  );
};

export const SimulatorHttp = HttpApiBuilder.group(
  Api,
  "simulator",
  Effect.fnUntraced(function* (handlers) {
    const { API_URL, DISCORD_CHANNEL_ID } = yield* Env;
    const client = (yield* HttpClient.HttpClient).pipe(
      HttpClient.filterStatusOk,
      HttpClient.mapRequest(HttpClientRequest.prependUrl(API_URL)),
    );

    const orWhyNot = Effect.catch(
      (error: HttpClientError.HttpClientError | Schema.SchemaError) =>
        Effect.flatMap(whyNot(error), notDone),
    );

    return handlers.handleAll({
      defaults: () => Effect.succeed({ channelId: DISCORD_CHANNEL_ID }),

      send: ({ payload }) =>
        HttpClientRequest.post("/simulate/discord").pipe(
          HttpClientRequest.schemaBodyJson(Simulation)(payload),
          Effect.orDie,
          Effect.flatMap(client.execute),
          Effect.flatMap(HttpClientResponse.schemaBodyJson(Sent)),
          orWhyNot,
        ),

      preview: ({ payload: { activity, ...player } }) =>
        HttpClientRequest.post("/simulate/discord/card-preview").pipe(
          HttpClientRequest.schemaBodyJson(
            Schema.Struct({
              rsn: CardPreview.fields.rsn,
              accountType: CardPreview.fields.accountType,
              activities: Schema.Array(CardPreview.fields.activity),
            }),
          )({ ...player, activities: [activity] }),
          Effect.orDie,
          Effect.flatMap(client.execute),
          Effect.flatMap((response) => response.arrayBuffer),
          Effect.map((bytes) => new Uint8Array(bytes)),
          orWhyNot,
        ),
    });
  }),
);
