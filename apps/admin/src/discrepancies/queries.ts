import { Layer } from "effect";
import { UiHttpApi } from "effect/ui";

import { ActivitiesTag } from "../activities/activities-api.ts";
import { inBrowser, target } from "../api/admin-client.ts";
import { ItemsTag } from "../items/items-api.ts";
import { DiscrepanciesTag } from "./discrepancies-api.ts";
import { FixKnownMistake, IgnoreDiscrepancy } from "./handle-many.ts";

export class ListDiscrepancies extends UiHttpApi.QueryService<ListDiscrepancies>()(
  "discrepancies/ListDiscrepancies",
  {
    ...inBrowser,
    group: "discrepancies",
    endpoint: "list",
    tags: [DiscrepanciesTag],
  },
) {}

export class FindDiscrepancy extends UiHttpApi.QueryService<FindDiscrepancy>()(
  "discrepancies/FindDiscrepancy",
  {
    ...inBrowser,
    group: "discrepancies",
    endpoint: "find",
    tags: [DiscrepanciesTag],
  },
) {}

export class Reconcile extends UiHttpApi.CommandService<Reconcile>()(
  "discrepancies/Reconcile",
  {
    ...target,
    group: "discrepancies",
    endpoint: "reconcile",
    invalidates: () => [ActivitiesTag, DiscrepanciesTag, ItemsTag],
  },
) {}

export class RemoveDifferentItems extends UiHttpApi.CommandService<RemoveDifferentItems>()(
  "discrepancies/RemoveDifferentItems",
  {
    ...target,
    group: "discrepancies",
    endpoint: "removeItems",
    invalidates: () => [ActivitiesTag, DiscrepanciesTag, ItemsTag],
  },
) {}

export class Dismiss extends UiHttpApi.CommandService<Dismiss>()(
  "discrepancies/Dismiss",
  {
    ...target,
    group: "discrepancies",
    endpoint: "dismiss",
    invalidates: () => [DiscrepanciesTag],
  },
) {}

export const layer = Layer.mergeAll(
  ListDiscrepancies.layer,
  FindDiscrepancy.layer,
  Reconcile.layer,
  RemoveDifferentItems.layer,
  Dismiss.layer,
  FixKnownMistake.layer,
  IgnoreDiscrepancy.layer,
);
