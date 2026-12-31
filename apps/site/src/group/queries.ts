import { UiHttpApi } from "effect/ui";

import { fromSite } from "../api/site-client.ts";

export class GetGroup extends UiHttpApi.QueryService<GetGroup>()("GetGroup", {
  ...fromSite,
  group: "groups",
  endpoint: "get",
}) {}

export class GetGroupActivities extends UiHttpApi.QueryService<GetGroupActivities>()(
  "GetGroupActivities",
  { ...fromSite, group: "groups", endpoint: "activities" },
) {}

export class GetGroupHiscores extends UiHttpApi.QueryService<GetGroupHiscores>()(
  "GetGroupHiscores",
  { ...fromSite, group: "hiscores", endpoint: "batch" },
) {}
