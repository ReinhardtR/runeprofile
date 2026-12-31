import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { Api } from "../api/api.ts";
import * as DuplicatesSql from "./duplicates-sql.ts";

export const DuplicatesHttp = HttpApiBuilder.group(
  Api,
  "duplicates",
  Effect.fnUntraced(function* (handlers) {
    const queries = yield* DuplicatesSql.make;
    return handlers.handleAll({
      find: ({ payload }) => queries.find(payload.types),
      list: ({ payload }) => queries.list(payload),
    });
  }),
);
