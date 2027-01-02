import { Layer } from "effect";
import { Case } from "effect/ui/testing";

import { GetItemAtlas } from "../api/item-atlas.ts";
import { repeatedActivities } from "../testing/example-activities.ts";
import { BROKEN, queriesOn } from "../testing/fake-api.ts";
import { GroupActivities } from "./group-activities.ts";
import { GetGroupActivities } from "./queries.ts";

const props = { name: "Example", page: 1 };
const answering = (answer: unknown) =>
  queriesOn(Layer.mergeAll(GetGroupActivities.layer, GetItemAtlas.layer), {
    "/groups/Example/activities": answer,
  });

export const GroupActivitiesCases = Case.make(GroupActivities, {
  samePlayer: {
    props,
    layer: answering({
      activities: repeatedActivities({ days: 5, perDay: 2 }),
      total: 21,
      page: 1,
      pageSize: 10,
    }),
  },
  none: {
    props,
    layer: answering({ activities: [], total: 0, page: 1, pageSize: 10 }),
  },
  broken: { props, layer: answering(BROKEN) },
});
