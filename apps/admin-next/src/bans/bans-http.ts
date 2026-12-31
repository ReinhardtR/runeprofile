import { Effect, Option } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { Api } from "../api/api.ts";
import { notDone } from "../api/not-done.ts";
import { ApiRpc } from "../platform/api-rpc.ts";
import * as BansSql from "./bans-sql.ts";

const orNotDone = (message: string) =>
  Effect.flatMap(
    Option.match({
      onNone: () => notDone(message),
      onSome: () => Effect.void,
    }),
  );

export const BansHttp = HttpApiBuilder.group(
  Api,
  "bans",
  Effect.fnUntraced(function* (handlers) {
    const api = yield* ApiRpc;
    const queries = yield* BansSql.make;
    return handlers.handleAll({
      list: () => queries.list(),
      ban: ({ payload }) => api.banAccount(payload),
      unban: ({ payload }) =>
        queries.unban(payload.accountId).pipe(orNotDone("They aren't banned.")),
      listRefused: () => queries.listRefused(),
      setAllowed: ({ payload }) =>
        queries
          .setAllowed(payload)
          .pipe(orNotDone("This profile isn't refused anymore.")),
    });
  }),
);
