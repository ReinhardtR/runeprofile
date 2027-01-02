import { Option, Schema } from "effect";
import { UiHttpApi } from "effect/ui";

import { ClanName } from "@runeprofile/contract/site/clans";
import { ActivityType } from "@runeprofile/domain/activity";

import { fromSite, inBrowser } from "../api/site-client.ts";

const PAGE = { limit: 100, direction: "next" } as const;

/** The clan in an address, if one could have that name. */
export const clanIn = Schema.decodeOption(Schema.Struct({ name: ClanName }));

export class GetClan extends UiHttpApi.QueryService<GetClan>()("GetClan", {
  ...fromSite,
  group: "clans",
  endpoint: "get",
}) {}

export class GetClanMembers extends UiHttpApi.QueryService<GetClanMembers>()(
  "GetClanMembers",
  { ...fromSite, ...inBrowser, group: "clans", endpoint: "members" },
) {}

export class GetMembersWithoutProfile extends UiHttpApi.QueryService<GetMembersWithoutProfile>()(
  "GetMembersWithoutProfile",
  { ...fromSite, ...inBrowser, group: "clans", endpoint: "withoutProfile" },
) {}

export class GetClanMoments extends UiHttpApi.QueryService<GetClanMoments>()(
  "GetClanMoments",
  { ...fromSite, ...inBrowser, group: "clans", endpoint: "moments" },
) {}

export class ListClanActivities extends UiHttpApi.InfiniteService<ListClanActivities>()(
  "ListClanActivities",
  {
    ...fromSite,
    ...inBrowser,
    group: "clans",
    endpoint: "activities",
    args: { name: Schema.String, types: Schema.Array(ActivityType) },
    items: (page) => page.activities,
    key: (activity) => activity.id,
    cursor: Schema.String,
    next: (lastPage) => Option.fromNullOr(lastPage.nextCursor),
    request: ({ name, types }, cursor) => ({
      params: { name },
      query: {
        ...PAGE,
        ...(types.length > 0 && { activityTypes: types }),
        ...(Option.isSome(cursor) && { cursor: cursor.value }),
      },
    }),
  },
) {}
