import { Option, Schema } from "effect";
import { UiHttpApi } from "effect/ui";

import { fromSite, inBrowser } from "../api/site-client.ts";

export class SearchPlayers extends UiHttpApi.QueryService<SearchPlayers>()(
  "SearchPlayers",
  { ...fromSite, ...inBrowser, group: "profiles", endpoint: "search" },
) {}

export class SearchClansAndGroups extends UiHttpApi.QueryService<SearchClansAndGroups>()(
  "SearchClansAndGroups",
  { ...fromSite, ...inBrowser, group: "search", endpoint: "clansAndGroups" },
) {}

export class ListSupportingClans extends UiHttpApi.QueryService<ListSupportingClans>()(
  "ListSupportingClans",
  { ...fromSite, group: "search", endpoint: "supportingClans" },
) {}

export class ListClans extends UiHttpApi.InfiniteService<ListClans>()(
  "ListClans",
  {
    ...fromSite,
    group: "search",
    endpoint: "clanList",
    items: (page) => page.clans,
    key: (clan) => clan.name,
    cursor: Schema.Finite,
    next: (lastPage) => Option.fromNullOr(lastPage.nextPage),
    request: (_, cursor) => ({
      query: Option.isSome(cursor) ? { page: cursor.value } : {},
    }),
  },
) {}
