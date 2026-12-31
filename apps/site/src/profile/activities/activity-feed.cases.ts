import { Layer } from "effect";
import { Case } from "effect/ui/testing";

import { GetItemAtlas } from "../../api/item-atlas.ts";
import { repeatedActivities } from "../../testing/example-activities.ts";
import { BROKEN, queriesOn } from "../../testing/fake-api.ts";
import { ListActivities } from "../queries.ts";
import { ActivityFeed } from "./activity-feed.ts";

const props = { username: "Example" };
const answering = (answer: unknown) =>
  queriesOn(Layer.mergeAll(ListActivities.layer, GetItemAtlas.layer), {
    "/profiles/Example/activities": answer,
  });

export const ActivityFeedCases = Case.make(ActivityFeed, {
  long: {
    props,
    layer: answering({
      activities: repeatedActivities({ days: 4, perDay: 5 }),
      nextCursor: "more",
      hasMore: true,
    }),
  },
  none: {
    props,
    layer: answering({ activities: [], nextCursor: null, hasMore: false }),
  },
  broken: { props, layer: answering(BROKEN) },
});
