import { layer } from "@effect/vitest";
import { Effect, Layer, Ref } from "effect";
import { Component } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { GetItemAtlas } from "../../api/item-atlas.ts";
import { SiteClient } from "../../api/site-client.ts";
import { ApiFake } from "../../testing/api-fake.ts";
import { FakeAnswers } from "../../testing/fake-answers.ts";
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

const failedAnswer = Effect.sync(() => new Response(null, { status: 500 }));
const tryAgain = HtmlLocator.role("button", { name: "Try again" });

layer(
  Layer.unwrap(
    Effect.map(Ref.make(true), (isFirst) =>
      feedWhere(
        Effect.flatMap(Ref.getAndSet(isFirst, false), (isFirst) =>
          isFirst ? failedAnswer : Effect.sync(() => everything.clone()),
        ),
      ),
    ),
  ),
)("when the picked kind can't be loaded", (it) => {
  it.effect("says so, and can be asked for it again", () =>
    Effect.gen(function* () {
      const play = yield* pickLevelUps;
      yield* play.expect(Locator.text("Couldn't load the activity")).toExist();
      yield* play.expect(Locator.text("None tracked yet")).toBeAbsent();
      yield* play.click(tryAgain);
      yield* play.expect(petLine).toExist();
    }),
  );
});

const feedWhereOlder = (older: Effect.Effect<Response>) =>
  FakeAnswers((url) =>
    !url.pathname.endsWith("/activities")
      ? undefined
      : url.searchParams.has("cursor")
        ? older
        : Effect.sync(() =>
            Response.json({
              activities: [pet],
              nextCursor: "older",
              hasMore: true,
            }),
          ),
  ).pipe(Layer.provideMerge(ApiFake([])), Layer.provideMerge(TestHost.layer()));

const button = (name: string) => HtmlLocator.role("button", { name });

layer(feedWhereOlder(Effect.never))("while older ones load", (it) => {
  it.effect("the button keeps its name and the focus", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Feed, { username: "Example" });
      yield* play.focus(button("Load more"));
      yield* play.click(button("Load more"));
      yield* play
        .expect(button("Load more"))
        .toHaveAttribute("aria-disabled", "true");
      yield* play.expect(button("Load more")).toBeFocused();
    }),
  );
});

layer(feedWhereOlder(failedAnswer))("when older ones can't be loaded", (it) => {
  it.effect("says so on the button, and keeps the list", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Feed, { username: "Example" });
      yield* play.click(button("Load more"));
      yield* play.expect(button("Couldn't load more. Try again")).toExist();
      yield* play.expect(petLine).toExist();
    }),
  );
});
