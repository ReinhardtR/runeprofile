import { Layer } from "effect";
import { UiHttpApi } from "effect/ui";

import { AccountsTag } from "../accounts/account.ts";
import { inBrowser } from "../api/admin-client.ts";

export class SearchClans extends UiHttpApi.QueryService<SearchClans>()(
  "clans/SearchClans",
  { ...inBrowser, group: "clans", endpoint: "search" },
) {}

export class ListMembers extends UiHttpApi.QueryService<ListMembers>()(
  "clans/ListMembers",
  {
    ...inBrowser,
    group: "clans",
    endpoint: "listMembers",
    tags: [AccountsTag],
  },
) {}

export const layer = Layer.mergeAll(SearchClans.layer, ListMembers.layer);
