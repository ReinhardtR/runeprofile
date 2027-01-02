import { Effect, Layer } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { Api } from "../api/api.ts";
import { ApiKeys } from "./api-keys.ts";

export const ApiKeysHttp = HttpApiBuilder.group(
  Api,
  "apiKeys",
  Effect.fnUntraced(function* (handlers) {
    const apiKeys = yield* ApiKeys;
    return handlers.handleAll({
      list: () => apiKeys.list,
      create: ({ payload }) => apiKeys.create(payload),
      setActive: ({ payload }) => apiKeys.setActive(payload),
      setTier: ({ payload }) => apiKeys.setTier(payload),
      remove: ({ payload }) => apiKeys.remove(payload.id),
    });
  }),
).pipe(Layer.provide(ApiKeys.layer));
