import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import type { ClanActivity } from "@runeprofile/contract/site/clans";
import { ClanNotFound } from "@runeprofile/contract/site/errors";
import { withDropName } from "@runeprofile/domain/activity-names";

import { addToLog } from "../platform/request-log.ts";
import { Api } from "../site/api.ts";
import { ClanMoments } from "./clan-moments.ts";
import { ClanRosters } from "./clan-rosters.ts";
import { Clans, type FeedItem } from "./clans.ts";

const toActivity = ({ addedAt, activity, ...row }: FeedItem): ClanActivity => ({
  ...row,
  ...withDropName(activity),
});

export const ClansHttp = HttpApiBuilder.group(
  Api,
  "clans",
  Effect.fnUntraced(function* (handlers) {
    const clans = yield* Clans;
    const clanMoments = yield* ClanMoments;
    const rosters = yield* ClanRosters;
    return handlers.handleAll({
      get: Effect.fnUntraced(function* ({ params: { name }, query }) {
        yield* addToLog({ clan_name: name });
        const { members, total, page } = yield* Effect.all(
          {
            members: clans.members(name, query),
            total: clans.countMembers(name),
            page: clans.page(name),
          },
          { concurrency: "unbounded" },
        );
        if (total === 0) return yield* new ClanNotFound();
        const { rows, ...cursors } = members;
        return {
          name: rows[0]?.clan.name ?? name,
          total,
          page,
          members: rows,
          ...cursors,
        };
      }),

      members: Effect.fnUntraced(function* ({ params: { name } }) {
        yield* addToLog({ clan_name: name });
        return { members: yield* clans.allMembers(name) };
      }),

      withoutProfile: Effect.fnUntraced(function* ({ params: { name } }) {
        yield* addToLog({ clan_name: name });
        return yield* rosters.newcomers(name);
      }),

      moments: Effect.fnUntraced(function* ({ params: { name } }) {
        yield* addToLog({ clan_name: name });
        return { moments: yield* clanMoments.get(name) };
      }),

      activities: Effect.fnUntraced(function* ({ params: { name }, query }) {
        yield* addToLog({ clan_name: name });
        const { rows, ...cursors } = yield* clans.activities(name, query);
        return { activities: rows.map(toActivity), ...cursors };
      }),
    });
  }),
);
