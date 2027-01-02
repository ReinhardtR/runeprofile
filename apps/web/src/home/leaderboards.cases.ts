import { Layer } from "effect";
import { Case } from "effect/ui/testing";

import type { EventLeaderboards } from "@runeprofile/contract/site/metrics";

import { GetItemAtlas } from "../api/item-atlas.ts";
import { examplePlayer } from "../testing/example-activities.ts";
import { BROKEN, queriesOn } from "../testing/fake-api.ts";
import { Leaderboards } from "./leaderboards.ts";
import { GetEventLeaderboards } from "./queries.ts";

const event = {
  name: "An event",
  clogItemIds: [34646, 34717],
  purpleItemIds: [34717],
  launchesAt: null,
};
const answering = (answer: EventLeaderboards | typeof BROKEN) =>
  queriesOn(Layer.mergeAll(GetEventLeaderboards.layer, GetItemAtlas.layer), {
    "/metrics/event-leaderboards": answer,
  });

const entry = {
  ...examplePlayer,
  obtained: 1,
  quantity: 2,
  items: [{ id: 34717, quantity: 2 }],
};

export const LeaderboardsCases = Case.make(Leaderboards, {
  one: {
    props: { event },
    layer: answering({
      clog: [entry],
      purples: [entry],
      updatedAt: "2026-12-30T12:00:00Z",
    }),
  },
  nobody: {
    props: { event },
    layer: answering({ clog: [], purples: [], updatedAt: null }),
  },
  broken: { props: { event }, layer: answering(BROKEN) },
});
