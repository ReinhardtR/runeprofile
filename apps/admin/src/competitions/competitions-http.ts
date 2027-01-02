import { Effect, Option } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { Api } from "../api/api.ts";
import { notDone } from "../api/not-done.ts";
import * as CompetitionsSql from "./competitions-sql.ts";

export const CompetitionsHttp = HttpApiBuilder.group(
  Api,
  "competitions",
  Effect.fnUntraced(function* (handlers) {
    const queries = yield* CompetitionsSql.make;
    return handlers.handleAll({
      list: ({ payload }) => queries.list(payload.name),
      delete: Effect.fnUntraced(function* ({ payload }) {
        const removed = yield* queries.remove(payload);
        if (Option.isNone(removed)) {
          return yield* notDone(
            "This competition changed since you looked. Nothing was deleted.",
          );
        }
      }),
    });
  }),
);
