import { Schema } from "effect";
import { UiHttpApi } from "effect/ui";

import { GroupName } from "@runeprofile/contract/site/groups";

import { fromSite } from "../api/site-client.ts";

/** Whether a group could have it. */
export const isGroupName = Schema.is(GroupName);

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
