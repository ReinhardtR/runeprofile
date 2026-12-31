import { layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { Component } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { FakeAnswers } from "../../api/fake-answers.ts";
import { GetItemAtlas } from "../../api/item-atlas.ts";
import { SiteClient } from "../../api/site-client.ts";
import { ApiFake } from "../../testing/api-fake.ts";
import { ListActivities } from "../queries.ts";
import { ActivityFeed } from "./activity-feed.ts";

const pet = {
  id: "1",
  type: "pet_obtained",
  data: { itemId: 13262, count: 1 },
  createdAt: "2026-01-01T00:00:00.000Z",
};
const everything = Response.json({
  activities: [pet],
  nextCursor: null,
  hasMore: false,
});

const petLine = Locator.text(/Received a new pet/);

const Feed = ActivityFeed.pipe(
  Component.provide(
    Layer.mergeAll(ListActivities.layer, GetItemAtlas.layer).pipe(
      Layer.provide(SiteClient.layer),
    ),
  ),
);

const feedWhere = (picked: Effect.Effect<Response>) =>
  FakeAnswers((url) =>
    url.pathname.endsWith("/activities")
      ? url.searchParams.has("activityTypes")
        ? picked
        : Effect.sync(() => everything.clone())
      : undefined,
  ).pipe(Layer.provideMerge(ApiFake([])), Layer.provideMerge(TestHost.layer()));

const pickLevelUps = Effect.gen(function* () {
  const play = yield* HtmlPlay.make(Feed, { username: "Example" });
  yield* play.expect(petLine).toExist();
  yield* play.click(HtmlLocator.role("button", { name: "Filter" }));
  yield* play.click(HtmlLocator.role("menuitemcheckbox", { name: "Level Up" }));
  return play;
});

layer(feedWhere(Effect.never))("while the picked kind loads", (it) => {
  it.effect("the list of before is gone", () =>
    Effect.gen(function* () {
      const play = yield* pickLevelUps;
      yield* play.expect(petLine).toBeAbsent();
      yield* play.expect(Locator.text("None tracked yet")).toBeAbsent();
    }),
  );
});

layer(feedWhere(Effect.sync(() => new Response(null, { status: 500 }))))(
  "when the picked kind can't be loaded",
  (it) => {
    it.effect("says so, and not that there is nothing", () =>
      Effect.gen(function* () {
        const play = yield* pickLevelUps;
        yield* play
          .expect(
            Locator.text("Couldn't load the activity. Try again in a bit."),
          )
          .toExist();
        yield* play.expect(Locator.text("None tracked yet")).toBeAbsent();
      }),
    );
  },
);
