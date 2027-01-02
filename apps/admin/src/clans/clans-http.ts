import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { Api } from "../api/api.ts";
import * as ClansSql from "./clans-sql.ts";

export const ClansHttp = HttpApiBuilder.group(
  Api,
  "clans",
  Effect.fnUntraced(function* (handlers) {
    const queries = yield* ClansSql.make;
    return handlers.handleAll({
      search: ({ payload }) => {
        const term = payload.term.trim();
        return term === ""
          ? Effect.succeed([])
          : queries.search({ ...payload, term });
      },
      listMembers: ({ payload }) => queries.listMembers(payload.name),
    });
  }),
);
