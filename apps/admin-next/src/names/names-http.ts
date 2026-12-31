import { Array, Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { Api } from "../api/api.ts";
import { ApiRpc } from "../platform/api-rpc.ts";
import type { NameClaim } from "./names-api.ts";
import * as NamesSql from "./names-sql.ts";

export const NamesHttp = HttpApiBuilder.group(
  Api,
  "names",
  Effect.fnUntraced(function* (handlers) {
    const queries = yield* NamesSql.make;
    const apiRpc = yield* ApiRpc;
    return handlers.handleAll({
      list: () =>
        Effect.map(
          queries.list(),
          Array.map(({ holder, name, ...claim }): NameClaim => ({
            ...claim,
            wantedName: { name, holder },
          })),
        ),
      check: ({ payload }) => apiRpc.checkName(payload.accountId),
    });
  }),
);
