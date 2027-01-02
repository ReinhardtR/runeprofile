import { assert, layer } from "@effect/vitest";
import { Effect, Fiber, Layer } from "effect";
import { KeyValueStore } from "effect/persistence";
import { TestClock } from "effect/testing";
import { Router } from "effect/ui";
import { HtmlServer } from "effect/ui/html";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { App } from "../app.ts";
import { AppRoute } from "../routes.ts";
import { ApiFake } from "../testing/api-fake.ts";
import { FakeAnswers } from "../testing/fake-answers.ts";
import { PAGES } from "../testing/pages.ts";

const props = Router.props(AppRoute);

const { Home, Profile, Progress, Group } = PAGES;

for (const [url] of [Profile, Progress, Group]) {
  const site = Layer.mergeAll(
    Router.memory({ routes: AppRoute, url }),
    FakeAnswers(() => Effect.never).pipe(Layer.provideMerge(ApiFake([]))),
    KeyValueStore.layerMemory,
  ).pipe(Layer.provideMerge(TestHost.layer()));

  layer(site)(`${url}, while the API takes its time`, (it) => {
    it.effect("says that it's loading, with a way to somewhere else", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(App, props);
        yield* play.expect(HtmlLocator.role("status")).toHaveText("Loading");
        yield* play.expect(Locator.attr("href", Home[0])).toExist();
      }),
    );

    it.effect("does so too when the server gives up", () =>
      Effect.gen(function* () {
        const rendering = yield* HtmlServer.renderToHtml(App, props, {
          budget: "10 seconds",
        }).pipe(Effect.forkChild);
        yield* TestClock.adjust("10 seconds");
        const { html } = yield* Fiber.join(rendering);
        assert.include(html, "Loading</p>");
        assert.include(html, `href="${Home[0]}"`);
      }),
    );
  });
}
