import { UiHttpApi } from "effect/ui";

import { fromSite, inBrowser } from "../api/site-client.ts";

export class SearchPlayers extends UiHttpApi.QueryService<SearchPlayers>()(
  "SearchPlayers",
  { ...fromSite, ...inBrowser, group: "profiles", endpoint: "search" },
) {}
