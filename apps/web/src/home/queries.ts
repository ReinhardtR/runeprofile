import { UiHttpApi } from "effect/ui";

import { fromSite, inBrowser } from "../api/site-client.ts";

export class GetMetrics extends UiHttpApi.QueryService<GetMetrics>()(
  "GetMetrics",
  { ...fromSite, group: "metrics", endpoint: "get" },
) {}

export class GetEventLeaderboards extends UiHttpApi.QueryService<GetEventLeaderboards>()(
  "GetEventLeaderboards",
  {
    ...fromSite,
    group: "metrics",
    endpoint: "eventLeaderboards",
    // They are counted every hour, also while the page stays open.
    staleTime: "1 minute",
    refetchInterval: "10 minutes",
  },
) {}

export class GetExampleClan extends UiHttpApi.QueryService<GetExampleClan>()(
  "GetExampleClan",
  { ...fromSite, ...inBrowser, group: "metrics", endpoint: "exampleClan" },
) {}
