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
import { fakeApi } from "../testing/fake-api.ts";

const waiting: Customization = {
  username: "archive_0a1b2c3d",
  badge: "supporter",
  cosmetics: {},
  patreon: null,
};

const Site = Layer.mergeAll(
  Router.memory({ routes: AppRoute, url: "/customize" }),
  fakeApi({ ...exampleSite, "/customize/session": waiting }),
  KeyValueStore.layerMemory,
).pipe(Layer.provideMerge(TestHost.layer()));

const button = (name: string) => HtmlLocator.role("button", { name });

layer(Site)("someone who waits for their name", (it) => {
  it.effect("can pick a look without seeing it on their profile", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
      yield* TestClock.adjust("1 second");
      yield* play.expect(Locator.text("Couldn't load the profile")).toExist();
      yield* play.click(button("Embers"));
      yield* play.expect(button("Save look")).toBeEnabled();
    }),
  );
});
