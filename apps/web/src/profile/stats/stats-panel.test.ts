import { layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { KeyValueStore } from "effect/persistence";
import { TestClock } from "effect/testing";
import { Router } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { App } from "../../app.ts";
import { AppRoute } from "../../routes.ts";
import { exampleSite } from "../../testing/example-site.ts";
import { fakeApi } from "../../testing/fake-api.ts";

const page = Layer.mergeAll(
  Router.memory({ routes: AppRoute, url: "/Example" }),
  fakeApi(exampleSite),
  KeyValueStore.layerMemory,
).pipe(Layer.provideMerge(TestHost.layer()));

const tab = (name: string) => HtmlLocator.role("tab", { name });
const tip = Locator.and(
  Locator.className("animate-appear"),
  Locator.attr("data-open", ""),
);

layer(page)("the tabs of the stats", (it) => {
  it.effect("tell what they are", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
      yield* play.focus(tab("Quests"));
      yield* TestClock.adjust("1 second");
      yield* play.expect(tip).toHaveText("Quests");
    }),
  );
});
