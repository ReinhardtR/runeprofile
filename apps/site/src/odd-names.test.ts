import { describe, expect, layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { KeyValueStore } from "effect/persistence";
import { Router } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { App } from "./app.ts";
import { AppRoute } from "./routes.ts";
import { ApiFake } from "./testing/api-fake.ts";
import { exampleProfile } from "./testing/example-profile.ts";

const NAMES = {
  "only a space": "%20",
  "a zero byte": "%00",
  "too long": "Someone-with-a-name-that-is-far-too-long",
};

const PAGES = {
  "/": /^No profile called/,
  "/clan/": /^No clan called/,
  "/group/": /^No group called/,
};

const siteAt = (url: string) =>
  Layer.mergeAll(
    Router.memory({ routes: AppRoute, url }),
    ApiFake([exampleProfile]),
    KeyValueStore.layerMemory,
  ).pipe(Layer.provideMerge(TestHost.layer()));

for (const [path, notFound] of Object.entries(PAGES)) {
  describe(path, () => {
    for (const [what, name] of Object.entries(NAMES)) {
      layer(siteAt(path + name))((it) => {
        it.effect(`doesn't find a name that is ${what}`, () =>
          Effect.gen(function* () {
            const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
            yield* play.expect(Locator.text(notFound)).toExist();
          }),
        );
      });
    }
  });
}

layer(siteAt("/%20Example%20"))("a copied name with spaces around it", (it) => {
  it.effect("finds the player", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
      expect(play.root.head().title).toBe("Example | RuneProfile");
      yield* play.expect(HtmlLocator.role("tab", { name: "Quests" })).toExist();
    }),
  );
});
