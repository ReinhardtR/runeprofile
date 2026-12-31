// @vitest-environment happy-dom
import { assert, layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { KeyValueStore } from "effect/persistence";
import { TestClock } from "effect/testing";
import { Router } from "effect/ui";
import { HtmlPlay, ssr } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";

import { App } from "../app.ts";
import { AppRoute } from "../routes.ts";
import { exampleSite } from "./example-site.ts";
import { fakeApi } from "./fake-api.ts";

// The render gives up on code that still has to be loaded from disk.
import.meta.glob("../**/*-page.ts", { eager: true });

/** An address of each page, and something the server has to put on it. */
const PAGES: Record<AppRoute["_tag"], readonly [url: string, text: string]> = {
  Home: ["/", "The Fractured Archive"],
  Guide: ["/info/guide", "RuneLite"],
  DiscordBot: ["/info/discord-bot", "Discord"],
  Aliases: ["/info/alias", "alias"],
  Terms: ["/legal/terms", "Terms"],
  Privacy: ["/legal/privacy", "Privacy"],
  Customize: ["/customize", "Loading"],
  CustomizeClan: ["/customize/clan", "Loading"],
  Clan: ["/clan/The%20Pax", "The Pax"],
  Group: ["/group/Example", "Activities"],
  Progress: ["/Example/progress", "Total level"],
  Profile: ["/Example", "Barrows Chests"],
  NotFound: ["/a/b/c", "not found"],
};

for (const [page, [url, text]] of Object.entries(PAGES)) {
  const site = Layer.mergeAll(
    Router.memory({ routes: AppRoute, url }),
    fakeApi(exampleSite),
    KeyValueStore.layerMemory,
  ).pipe(Layer.provideMerge(TestHost.layer()));

  layer(site, { buildPerTest: true })(page, (it) => {
    it.effect("is taken over as the server sent it", () =>
      Effect.gen(function* () {
        const { html, adopted } = yield* ssr(App, Router.props(AppRoute));
        assert.include(html, text);
        assert.include(adopted, "/App");
      }),
    );

    // What it has to hold is in check-every-view.ts.
    it.effect("is right once everything is loaded", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
        yield* TestClock.adjust("1 second");
        assert.include(play.root.head().title, "RuneProfile");
      }),
    );
  });
}
