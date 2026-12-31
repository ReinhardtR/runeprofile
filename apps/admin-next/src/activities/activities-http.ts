import { Effect, Layer } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { Api } from "../api/api.ts";
import { ApiRpc } from "../platform/api-rpc.ts";
import { Activities } from "./activities.ts";

export const ActivitiesHttp = HttpApiBuilder.group(
  Api,
  "activities",
  Effect.fnUntraced(function* (handlers) {
    const activities = yield* Activities;
    const apiRpc = yield* ApiRpc;
    return handlers.handleAll({
      list: ({ payload }) => activities.list(payload),
      create: ({ payload }) => activities.create(payload),
      update: ({ payload }) => activities.update(payload),
      remove: ({ payload }) => activities.remove(payload),
      listChannels: ({ payload }) =>
        apiRpc.listResendChannels(payload.accountId),
      resend: ({ payload }) => apiRpc.resendActivities(payload),
    });
  }),
).pipe(Layer.provide(Activities.layer));
