import { layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { Component } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";

import { FakeAnswers } from "../../api/fake-answers.ts";
import { GetItemAtlas } from "../../api/item-atlas.ts";
import { SiteClient } from "../../api/site-client.ts";
import { ApiFake } from "../../testing/api-fake.ts";
import { repeatedActivities } from "../../testing/example-activities.ts";
import { ListActivities } from "../queries.ts";
import { ActivityFeed } from "./activity-feed.ts";

const Feed = ActivityFeed.pipe(
  Component.provide(
    Layer.mergeAll(ListActivities.layer, GetItemAtlas.layer).pipe(
      Layer.provide(SiteClient.layer),
    ),
  ),
);

const secondPageNeverComes = FakeAnswers(({ searchParams }) =>
  searchParams.has("cursor")
    ? Effect.never
    : Effect.sync(() =>
        Response.json({
          activities: repeatedActivities({ days: 1, perDay: 2 }),
          nextCursor: "2",
          hasMore: true,
        }),
      ),
).pipe(Layer.provideMerge(ApiFake([])), Layer.provideMerge(TestHost.layer()));

layer(secondPageNeverComes)("the button for more activities", (it) => {
  it.effect.fails("can't be pressed again while they load", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Feed, { username: "Example" });
      const button = HtmlLocator.role("button", { name: "Load more" });
      yield* play.click(button);
      yield* play.expect(button).toBeDisabled();
    }),
  );
});
