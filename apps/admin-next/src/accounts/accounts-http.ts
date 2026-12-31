import { Effect, Layer } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { Api } from "../api/api.ts";
import { ApiRpc } from "../platform/api-rpc.ts";
import { Accounts } from "./accounts.ts";

export const AccountsHttp = HttpApiBuilder.group(
  Api,
  "accounts",
  Effect.fnUntraced(function* (handlers) {
    const accounts = yield* Accounts;
    const apiRpc = yield* ApiRpc;
    return handlers.handleAll({
      search: ({ payload }) => accounts.search(payload.term),
      find: ({ payload }) => accounts.find(payload.username),
      update: ({ payload }) => apiRpc.updateAccount(payload),
      remove: ({ payload }) => apiRpc.deleteAccount(payload.accountId),
      setResync: ({ payload }) => accounts.setResync(payload),
      setPerk: ({ payload }) => accounts.setPerk(payload),
      giveName: ({ payload }) => accounts.giveName(payload),
      clearName: ({ payload }) => accounts.clearName(payload),
    });
  }),
).pipe(Layer.provide(Accounts.layer));
