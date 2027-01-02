// @vitest-environment happy-dom
import { layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { KeyValueStore } from "effect/persistence";
import { Router } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";

import { App } from "../app.ts";
import { AppRoute } from "../routes.ts";
import { exampleSite } from "../testing/example-site.ts";
import { fakeApi } from "../testing/fake-api.ts";

const site = Layer.mergeAll(
  Router.memory({ routes: AppRoute, url: "/search/clans" }),
  fakeApi(exampleSite),
  KeyValueStore.layerMemory,
).pipe(Layer.provideMerge(TestHost.layer()));

layer(site)("Ctrl+K on the page to search on", (it) => {
  it.effect("puts the cursor back in the field", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
      const field = HtmlLocator.role("combobox");
      yield* play.expect(field).toBeFocused(false);
      yield* play.press("k", { ctrl: true });
      yield* play.expect(field).toBeFocused();
    }),
  );
});
