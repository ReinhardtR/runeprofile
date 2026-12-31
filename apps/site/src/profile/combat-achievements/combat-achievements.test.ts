import { layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { KeyValueStore } from "effect/persistence";
import { Router } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";

import { App } from "../../app.ts";
import { AppRoute } from "../../routes.ts";
import { exampleSite } from "../../testing/example-site.ts";
import { fakeApi } from "../../testing/fake-api.ts";

const page = Layer.mergeAll(
  Router.memory({ routes: AppRoute, url: "/Example?ca-panel=cas" }),
  fakeApi(exampleSite),
  KeyValueStore.layerMemory,
).pipe(Layer.provideMerge(TestHost.layer()));

const completed = HtmlLocator.role("combobox", { name: "Completed" });
const incomplete = HtmlLocator.role("option", { name: "Incomplete" });
const firstTask = HtmlLocator.role("button", { name: /^Noxious Foe/ });

layer(page, { buildPerTest: true })("the combat tasks", (it) => {
  it.effect("are a new list with other filters, from the top", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
      yield* play.click(firstTask);
      yield* play.expect(firstTask).toHaveAttribute("aria-expanded", "true");

      yield* play.click(completed);
      yield* play.click(incomplete);
      yield* play.expect(firstTask).toHaveAttribute("aria-expanded", "false");
    }),
  );

  it.effect("show no filter as picked after clearing them", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
      yield* play.click(completed);
      yield* play.click(incomplete);
      yield* play.expect(completed).toHaveText("Incomplete");

      yield* play.click(HtmlLocator.role("button", { name: "Clear filters" }));
      yield* play.expect(completed).toHaveText("All");
    }),
  );
});
