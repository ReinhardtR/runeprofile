import { Layer } from "effect";
import { UiHttpApi } from "effect/ui";

import { inBrowser, target } from "../api/admin-client.ts";
import { ActivitiesTag } from "./activities-api.ts";

export class ListActivities extends UiHttpApi.QueryService<ListActivities>()(
  "activities/ListActivities",
  {
    ...inBrowser,
    group: "activities",
    endpoint: "list",
    tags: [ActivitiesTag],
  },
) {}

export class ListResendChannels extends UiHttpApi.QueryService<ListResendChannels>()(
  "activities/ListResendChannels",
  { ...inBrowser, group: "activities", endpoint: "listChannels" },
) {}

export class CreateActivity extends UiHttpApi.CommandService<CreateActivity>()(
  "activities/CreateActivity",
  {
    ...target,
    group: "activities",
    endpoint: "create",
    invalidates: () => [ActivitiesTag],
  },
) {}

export class UpdateActivity extends UiHttpApi.CommandService<UpdateActivity>()(
  "activities/UpdateActivity",
  {
    ...target,
    group: "activities",
    endpoint: "update",
    invalidates: () => [ActivitiesTag],
  },
) {}

export class RemoveActivities extends UiHttpApi.CommandService<RemoveActivities>()(
  "activities/RemoveActivities",
  {
    ...target,
    group: "activities",
    endpoint: "remove",
    invalidates: () => [ActivitiesTag],
  },
) {}

export class ResendActivities extends UiHttpApi.CommandService<ResendActivities>()(
  "activities/ResendActivities",
  { ...target, group: "activities", endpoint: "resend" },
) {}

export const layer = Layer.mergeAll(
  ListActivities.layer,
  ListResendChannels.layer,
  CreateActivity.layer,
  UpdateActivity.layer,
  RemoveActivities.layer,
  ResendActivities.layer,
);
