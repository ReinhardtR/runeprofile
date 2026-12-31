import { Option, Schema } from "effect";
import { type Query, UiHttpApi } from "effect/ui";

import { Username } from "@runeprofile/contract/site/players";
import { ActivityType } from "@runeprofile/domain/activity";

import { fromSite, inBrowser } from "../api/site-client.ts";

/** The player in an address, if somebody could have that name. */
export const playerIn = Schema.decodeOption(
  Schema.Struct({ username: Username }),
);

const ACTIVITIES_PER_PAGE = 20;

export class GetProfile extends UiHttpApi.QueryService<GetProfile>()(
  "GetProfile",
  { ...fromSite, group: "profiles", endpoint: "get" },
) {}

export class GetHiscores extends UiHttpApi.QueryService<GetHiscores>()(
  "GetHiscores",
  { ...fromSite, ...inBrowser, group: "hiscores", endpoint: "get" },
) {}

export class ListActivities extends UiHttpApi.InfiniteService<ListActivities>()(
  "ListActivities",
  {
    ...fromSite,
    ...inBrowser,
    group: "profiles",
    endpoint: "activities",
    args: { username: Schema.String, types: Schema.Array(ActivityType) },
    items: (page) => page.activities,
    key: (activity) => activity.id,
    cursor: Schema.String,
    next: (lastPage) => Option.fromNullOr(lastPage.nextCursor),
    request: ({ username, types }, cursor) => ({
      params: { username },
      query: {
        limit: ACTIVITIES_PER_PAGE,
        ...(types.length > 0 && { activityTypes: types }),
        ...(Option.isSome(cursor) && { cursor: cursor.value }),
      },
    }),
  },
) {}

export type Hiscores = Query.Success<typeof GetHiscores>;
