import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { AccountNotFound } from "@runeprofile/contract/site/errors";
import { dropNameOf } from "@runeprofile/domain/activity-names";

import { Activities, type FeedItem } from "../activities/activities.ts";
import type { Page } from "../paging/page.ts";
import { RequestLog } from "../platform/request-log.ts";
import { Api } from "../site/api.ts";
import { Profiles } from "./profiles.ts";

const log = (fields: { readonly [field: string]: unknown }) =>
  Effect.flatMap(RequestLog, (log) => log.add(fields));

/** Someone who types `!log` in the game reads this one. */
const syncFirst = () =>
  new AccountNotFound({
    message:
      "Account not found. Click RuneProfile button in the Collection Log window - A guide can be found on the website.",
  });

const NEWEST_FIRST = { direction: "next" } as const;

const toActivities = ({ rows, nextCursor, hasMore }: Page<FeedItem>) => ({
  activities: rows.map(({ id, createdAt, activity }) => ({
    id,
    createdAt,
    ...activity,
    ...dropNameOf(activity),
  })),
  nextCursor,
  hasMore,
});

export const ProfilesHttp = HttpApiBuilder.group(
  Api,
  "profiles",
  Effect.fnUntraced(function* (handlers) {
    const profiles = yield* Profiles;
    const activities = yield* Activities;
    return handlers.handleAll({
      search: Effect.fnUntraced(function* ({ query: { q } }) {
        const found = yield* profiles.search(q.trim());
        yield* log({ search_query: q, result_count: found.length });
        return found;
      }),

      get: Effect.fnUntraced(function* ({ params: { username } }) {
        yield* log({ username });
        return yield* profiles.get(username);
      }),

      progress: Effect.fnUntraced(function* ({ params: { username } }) {
        yield* log({ username });
        return yield* profiles.progress(username);
      }),

      collectionLogPage: Effect.fnUntraced(function* ({
        params: { username, page },
      }) {
        yield* log({ username, clog_page: page });
        return yield* profiles
          .collectionLogPage(username, page)
          .pipe(Effect.catchTag("AccountNotFound", () => syncFirst()));
      }),

      activities: Effect.fnUntraced(function* ({
        params: { username },
        query,
      }) {
        yield* log({ username });
        return toActivities(
          yield* activities.ofPlayer(username, { ...query, ...NEWEST_FIRST }),
        );
      }),

      account: Effect.fnUntraced(function* ({ params: { id } }) {
        yield* log({ account_id: id });
        return yield* profiles.account(id);
      }),

      accountActivities: Effect.fnUntraced(function* ({
        params: { id },
        query,
      }) {
        yield* log({ account_id: id });
        return toActivities(
          yield* activities.ofAccount(id, { ...query, ...NEWEST_FIRST }),
        );
      }),
    });
  }),
);
