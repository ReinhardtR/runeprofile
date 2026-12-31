import { Array, Effect, Layer } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { Api } from "../api/api.ts";
import { Discrepancies } from "./discrepancies.ts";

export const DiscrepanciesHttp = HttpApiBuilder.group(
  Api,
  "discrepancies",
  Effect.fnUntraced(function* (handlers) {
    const discrepancies = yield* Discrepancies;
    return handlers.handleAll({
      list: () =>
        Effect.map(
          discrepancies.list,
          Array.map(({ accountId, username, detectedAt, items }) => {
            const toRemove = items.filter((item) => item.realQuantity === 0);
            return {
              accountId,
              username,
              detectedAt,
              toRemove: toRemove.length,
              toChange: items.length - toRemove.length,
            };
          }),
        ),
      find: ({ payload }) => discrepancies.find(payload.accountId),
      reconcile: ({ payload }) => discrepancies.reconcile(payload),
      removeItems: ({ payload }) => discrepancies.removeItems(payload),
      dismiss: ({ payload }) => discrepancies.dismiss(payload),
    });
  }),
).pipe(Layer.provide(Discrepancies.layer));
