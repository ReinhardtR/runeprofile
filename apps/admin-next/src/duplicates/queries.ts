import { Layer } from "effect";
import { UiHttpApi } from "effect/ui";

import { ActivitiesTag } from "../activities/activities-api.ts";
import { inBrowser } from "../api/admin-client.ts";
import { RemoveExtra } from "./remove-extra.ts";

export class FindDuplicateAccounts extends UiHttpApi.QueryService<FindDuplicateAccounts>()(
  "duplicates/FindDuplicateAccounts",
  {
    ...inBrowser,
    group: "duplicates",
    endpoint: "find",
    tags: [ActivitiesTag],
    // It takes the database a while.
    staleTime: "5 minutes",
  },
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
  FindDuplicateAccounts.layer,
  ListPossibleDuplicates.layer,
  RemoveExtra.layer,
);
