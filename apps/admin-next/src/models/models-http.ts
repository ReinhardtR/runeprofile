import { Effect } from "effect";
import { HttpServerResponse } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import { Api } from "../api/api.ts";
import { ApiRpc } from "../platform/api-rpc.ts";
import { Env } from "../platform/env.ts";
import { ModelNotFound } from "./models-api.ts";

const keyOf = {
  player: (name: string) => name,
  pet: (name: string) => `${name}-pet`,
};

export const ModelsHttp = HttpApiBuilder.group(
  Api,
  "models",
  Effect.fnUntraced(function* (handlers) {
    const { BUCKET } = yield* Env;
    const api = yield* ApiRpc;
    return handlers.handleAll({
      find: Effect.fnUntraced(function* ({ payload: { username, kind } }) {
        const key = keyOf[kind](username.toLowerCase());
        const file = yield* Effect.promise(() => BUCKET.get(key));
        if (file === null) {
          return yield* new ModelNotFound({
            message:
              kind === "pet"
                ? `${username} has no pet model.`
                : `${username} never uploaded a model.`,
          });
        }
        return new Uint8Array(yield* Effect.promise(() => file.arrayBuffer()));
      }),

      face: Effect.fnUntraced(function* ({ params }) {
        const face = yield* api.drawFace(params.username);
        return HttpServerResponse.uint8Array(face, {
          contentType: "image/png",
          headers: { "cache-control": "private, max-age=600" },
        });
      }),
    });
  }),
);
