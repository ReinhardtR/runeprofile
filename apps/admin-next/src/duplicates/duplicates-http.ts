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
      search: Effect.fnUntraced(function* ({ payload: { after } }) {
        const players = yield* queries.listNext(after);
        const recent = players.filter(({ isRecent }) => isRecent);
        const isLast = players.length < DuplicatesSql.PLAYERS_PER_STEP;
        return {
          found: yield* queries.findAmong(recent.map(({ id }) => id)),
          looked: players.length,
          total: after === null ? (yield* queries.estimate()).total : null,
          next: isLast ? null : (players.at(-1)?.id ?? null),
        };
      }),
      list: ({ payload }) => queries.list(payload),
    });
  }),
);
