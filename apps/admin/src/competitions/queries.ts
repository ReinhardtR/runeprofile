import { Layer } from "effect";
import { UiHttpApi } from "effect/ui";

import { inBrowser, target } from "../api/admin-client.ts";
import { CompetitionsTag } from "./competitions-api.ts";

const group = "competitions";

export class ListCompetitions extends UiHttpApi.QueryService<ListCompetitions>()(
  "competitions/ListCompetitions",
  { ...inBrowser, group, endpoint: "list", tags: [CompetitionsTag] },
) {}

export class DeleteCompetition extends UiHttpApi.CommandService<DeleteCompetition>()(
  "competitions/DeleteCompetition",
  {
    ...target,
    group,
    endpoint: "delete",
    invalidates: () => [CompetitionsTag],
  },
) {}

export const layer = Layer.mergeAll(
  ListCompetitions.layer,
  DeleteCompetition.layer,
);
