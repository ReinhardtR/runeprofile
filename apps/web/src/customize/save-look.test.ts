// @vitest-environment happy-dom
import { layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { KeyValueStore } from "effect/persistence";
import { TestClock } from "effect/testing";
import { Router } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import type { Customization } from "@runeprofile/contract/site/customize";

import { App } from "../app.ts";
import { AppRoute } from "../routes.ts";
import { exampleSite } from "../testing/example-site.ts";
import { BROKEN, fakeApi } from "../testing/fake-api.ts";

const supporter: Customization = {
  username: "Example",
  badge: "supporter",
  cosmetics: {},
  patreon: null,
};

const Site = Layer.mergeAll(
  Router.memory({ routes: AppRoute, url: "/customize" }),
  fakeApi({
    ...exampleSite,
    "/customize/session": supporter,
    "/customize/look": BROKEN,
  }),
  KeyValueStore.layerMemory,
).pipe(Layer.provideMerge(TestHost.layer()));

const button = (name: string) => HtmlLocator.role("button", { name });
const problem = HtmlLocator.role("alert");
const saveBar = Locator.attr("data-save-bar", "");

layer(Site)("a look that couldn't be saved", (it) => {
  it.effect("says so once, beside the button to try again", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
      yield* TestClock.adjust("1 second");
      yield* play.click(button("Embers"));
      yield* play.click(button("Save look"));
      yield* TestClock.adjust("1 second");
      yield* play.expect(problem).toHaveCount(1);
      yield* play.expect(Locator.inside(saveBar, problem)).toExist();
      yield* play.expect(button("Save look")).toBeEnabled();
    }),
  );
});
