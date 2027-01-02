import { Layer } from "effect";
import { Case } from "effect/ui/testing";

import { GetItemAtlas } from "../api/item-atlas.ts";
import { repeatedActivities } from "../testing/example-activities.ts";
import { BROKEN, queriesOn } from "../testing/fake-api.ts";
import { Feed } from "./feed.ts";
import { ListClanActivities } from "./queries.ts";

const props = { name: "The Pax" };
const answering = (answer: unknown) =>
  queriesOn(Layer.mergeAll(ListClanActivities.layer, GetItemAtlas.layer), {
    "/clans/The%20Pax/activities": answer,
  });
const page = {
  nextCursor: null,
  prevCursor: null,
  hasMore: false,
  hasPrev: false,
};

export const FeedCases = Case.make(Feed, {
  /** More on a day than fits in a row. */
  samePlayerEachDay: {
    props,
    layer: answering({
      ...page,
      activities: repeatedActivities({ days: 3, perDay: 14 }),
    }),
  },
  quietWeek: { props, layer: answering({ ...page, activities: [] }) },
  broken: { props, layer: answering(BROKEN) },
});
