import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import type { ClanActivity } from "@runeprofile/contract/site/clans";
import { droppedItemNameOf, named } from "@runeprofile/domain/item-names";

import { addToLog } from "../platform/request-log.ts";
import { Api } from "../site/api.ts";
import { ClanMoments } from "./clan-moments.ts";
import { Clans, type FeedItem } from "./clans.ts";

const toActivity = ({ addedAt, activity, ...row }: FeedItem): ClanActivity =>
  activity.type === "valuable_drop"
    ? {
        ...row,
        ...activity,
        ...named(droppedItemNameOf(activity.data.itemId)),
      }
    : { ...row, ...activity };

export const ClansHttp = HttpApiBuilder.group(
  Api,
  "clans",
  Effect.fnUntraced(function* (handlers) {
    const clans = yield* Clans;
    const clanMoments = yield* ClanMoments;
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
