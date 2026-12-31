import { Effect, Layer } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { Api } from "../api/api.ts";
import { Items } from "./items.ts";

export const ItemsHttp = HttpApiBuilder.group(
  Api,
  "items",
  Effect.fnUntraced(function* (handlers) {
    const items = yield* Items;
    return handlers.handleAll({
      list: ({ payload }) => items.list(payload.accountId),
      setQuantity: ({ payload }) => items.setQuantity(payload),
      remove: ({ payload }) => items.remove(payload),
      clear: ({ payload }) => items.clear(payload.accountId),
    });
  }),
).pipe(Layer.provide(Items.layer));
