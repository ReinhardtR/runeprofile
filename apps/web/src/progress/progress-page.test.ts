import { layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { KeyValueStore } from "effect/persistence";
import { Router } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import type { Progress } from "@runeprofile/contract/site/profiles";

import { App } from "../app.ts";
import { AppRoute } from "../routes.ts";
import { ApiFake } from "../testing/api-fake.ts";
import { FakeAnswers } from "../testing/fake-answers.ts";

/** 1 Jan 2026 */
const JANUARY = 20_454;

/** Their collection log goes back further than their XP. */
const progress: Progress = {
  username: "Example",
  accountType: { id: 0, key: "normal", name: "Normal" },
  perks: null,
  updatedAt: "2026-01-31 10:00:00",
  today: JANUARY + 30,
  trackedSince: JANUARY + 10,
  skills: [
    {
      name: "Attack",
      total: 100_000,
      gains: [
        [JANUARY + 20, 10_000],
        [JANUARY + 25, 10_000],
      ],
    },
  ],
  bosses: [],
  collectionLog: [
    { day: JANUARY - 700, isOld: true, itemIds: [13262] },
    { day: JANUARY + 5, isOld: false, itemIds: [7979] },
  ],
  events: [],
};

const pageAt = (url: string) =>
  Layer.mergeAll(
    Router.memory({ routes: AppRoute, url }),
    FakeAnswers(({ pathname }) =>
      pathname.endsWith("/progress")
        ? Effect.sync(() => Response.json(progress))
        : undefined,
    ).pipe(Layer.provideMerge(ApiFake([]))),
    KeyValueStore.layerMemory,
  ).pipe(Layer.provideMerge(TestHost.layer()));

const button = (name: string | RegExp) => HtmlLocator.role("button", { name });

layer(pageAt("/Example/progress"))("the player", (it) => {
  it.effect("is a picture, so no model has to load", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
      yield* play
        .expect(Locator.attr("src", "/api/profiles/models/Example/portrait"))
        .toExist();
    }),
  );
});

layer(pageAt("/Example/progress?period=week"))("as much XP", (it) => {
  it.effect("as in the period before is no rise", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
      const total = play.expect(button(/XP gained/));
      yield* total.toHaveText(/same as before/);
    }),
  );
});

layer(pageAt("/Example/progress"))("another period", (it) => {
  it.effect("starts with the last one of its kind", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
      yield* play.click(button("Earlier"));
      yield* play.expect(Locator.text("Last 30 days")).toBeAbsent();

      yield* play.click(button("Year"));
      yield* play.expect(Locator.text("Last 12 months")).toExist();
    }),
  );
});

layer(pageAt("/Example/progress?view=log"))(
  "a day from before the XP was tracked",
  (it) => {
    it.effect("leaves the graph of the XP in the period", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
        yield* play.click(button(/6 Jan 2026/));
        yield* play.click(button(/XP gained/));
        yield* play.expect(button("Show the whole period again")).toExist();
        yield* play
          .expect(Locator.text("No XP gained in these days."))
          .toBeAbsent();
      }),
    );
  },
);
