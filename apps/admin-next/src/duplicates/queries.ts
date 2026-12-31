import { Duration, Layer } from "effect";
import { UiHttpApi } from "effect/ui";

import { ActivitiesTag } from "../activities/activities-api.ts";
import { inBrowser } from "../api/admin-client.ts";

export class FindDuplicateAccounts extends UiHttpApi.QueryService<FindDuplicateAccounts>()(
  "duplicates/FindDuplicateAccounts",
  {
    ...inBrowser,
    group: "duplicates",
    endpoint: "find",
    // It takes long, and someone goes through it one by one.
    staleTime: Duration.infinity,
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
);
