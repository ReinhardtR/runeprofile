import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { MOST_FOUND } from "@runeprofile/contract/site/search";

import { ClanList } from "../clans/clan-list.ts";
import { Clans } from "../clans/clans.ts";
import { Groups } from "../groups/groups.ts";
import { addToLog } from "../platform/request-log.ts";
import { Api } from "../site/api.ts";

export const SearchHttp = HttpApiBuilder.group(
  Api,
  "search",
  Effect.fnUntraced(function* (handlers) {
    const clans = yield* Clans;
    const clanList = yield* ClanList;
    const groups = yield* Groups;
    return handlers.handleAll({
      clansAndGroups: Effect.fnUntraced(function* ({ query: { q } }) {
        const typed = q.trim();
        const found = yield* Effect.all(
          {
            clans: clans.search(typed, MOST_FOUND),
            groups: groups.search(typed, MOST_FOUND),
          },
          { concurrency: "unbounded" },
        );
        yield* addToLog({
          search_query: q,
          result_count: found.clans.length + found.groups.length,
        });
        return found;
      }),

      supportingClans: () =>
        Effect.map(clans.supporting, (clans) => ({ clans })),

      clanList: ({ query: { page = 1 } }) => clanList.page(page),
    });
  }),
);
