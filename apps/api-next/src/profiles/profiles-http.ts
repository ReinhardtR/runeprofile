import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { AccountNotFound } from "@runeprofile/contract/site/errors";
import { dropNameField } from "@runeprofile/domain/activity-names";

import { Activities, type FeedItem } from "../activities/activities.ts";
import { HiscoreChecks } from "../hiscores/hiscore-checks.ts";
import type { Page } from "../paging/page.ts";
import { Background } from "../platform/background.ts";
import { addToLog } from "../platform/request-log.ts";
import { Api } from "../site/api.ts";
import { Profiles } from "./profiles.ts";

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
    ...dropNameField(activity),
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
    const hiscoreChecks = yield* HiscoreChecks;

    /** For a page that someone opened. */
    const requestCheck = Effect.fnUntraced(function* (username: string) {
      const background = yield* Background;
      yield* background.run(
        "Asking for a check on the hiscores",
        hiscoreChecks.request(username),
      );
    });

    return handlers.handleAll({
      search: Effect.fnUntraced(function* ({ query: { q } }) {
        const found = yield* profiles.search(q.trim());
        yield* addToLog({ search_query: q, result_count: found.length });
        return found;
      }),

      get: Effect.fnUntraced(function* ({ params: { username } }) {
        yield* addToLog({ username });
        return yield* Effect.tap(
          profiles.get(username),
          requestCheck(username),
        );
      }),

      progress: Effect.fnUntraced(function* ({ params: { username } }) {
        yield* addToLog({ username });
        return yield* Effect.tap(
          profiles.progress(username),
          requestCheck(username),
        );
      }),

      collectionLogPage: Effect.fnUntraced(function* ({
        params: { username, page },
      }) {
        yield* addToLog({ username, clog_page: page });
        return yield* profiles
          .collectionLogPage(username, page)
          .pipe(Effect.catchTag("AccountNotFound", () => syncFirst()));
      }),

      activities: Effect.fnUntraced(function* ({
        params: { username },
        query,
      }) {
        yield* addToLog({ username });
        return toActivities(
          yield* activities.ofPlayer(username, { ...query, ...NEWEST_FIRST }),
        );
      }),

      account: Effect.fnUntraced(function* ({ params: { id } }) {
        yield* addToLog({ account_id: id });
        return yield* profiles.accountInfo(id);
      }),

      accountActivities: Effect.fnUntraced(function* ({
        params: { id },
        query,
      }) {
        yield* addToLog({ account_id: id });
        return toActivities(
          yield* activities.ofAccount(id, { ...query, ...NEWEST_FIRST }),
        );
      }),
    });
  }),
);
