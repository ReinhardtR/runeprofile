import { Layer } from "effect";
import { UiHttpApi } from "effect/ui";

import { ActivitiesTag } from "../activities/activities-api.ts";
import { inBrowser, target } from "../api/admin-client.ts";
import { RemoveExtra } from "./remove-extra.ts";

/** Not a query: nothing may ask for it by itself. */
export class SearchNext extends UiHttpApi.CommandService<SearchNext>()(
  "duplicates/SearchNext",
  { ...target, group: "duplicates", endpoint: "search" },
) {}

export class ListPossibleDuplicates extends UiHttpApi.QueryService<ListPossibleDuplicates>()(
  "duplicates/ListPossibleDuplicates",
  {
    ...inBrowser,
    group: "duplicates",
    endpoint: "list",
    tags: [ActivitiesTag],
  },
) {}

export const layer = Layer.mergeAll(
  SearchNext.layer,
  ListPossibleDuplicates.layer,
  RemoveExtra.layer,
);
