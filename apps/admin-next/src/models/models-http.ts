import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { Api } from "../api/api.ts";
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
    });
  }),
);
