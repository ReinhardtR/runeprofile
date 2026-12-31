import { Option, Schema } from "effect";
import { type Query, UiHttpApi } from "effect/ui";

import { ActivityType } from "@runeprofile/domain/activity";

import { fromSite, inBrowser } from "../api/site-client.ts";

/** Longer names can't exist, and the API would call them invalid. */
const MAX_USERNAME_LENGTH = 12;

/** Whether a player could have it, or the API turns it down as invalid. */
export const isUsername = (username: string) =>
  username.trim() !== "" && username.length <= MAX_USERNAME_LENGTH;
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
