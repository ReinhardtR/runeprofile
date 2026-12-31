// @vitest-environment happy-dom
import { assert, layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { KeyValueStore } from "effect/persistence";
import { TestClock } from "effect/testing";
import { Router } from "effect/ui";
import { HtmlPlay, ssr } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";
import { vi } from "vitest";

import { App } from "../app.ts";
import { AppRoute } from "../routes.ts";
import { exampleSite } from "./example-site.ts";
import { fakeApi } from "./fake-api.ts";

// The first page loads the code of the whole site, slow on a busy machine.
vi.setConfig({ testTimeout: 30_000 });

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

  layer(site)(page, (it) => {
    it.effect("is right, and taken over as the server sent it", () =>
      Effect.gen(function* () {
        const router = yield* Router.Router;
        // This also loads the code of its parts. Code that arrives halfway a
        // render on the server would be missing in what it sends.
        const title = yield* Effect.scoped(
          Effect.gen(function* () {
            const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
            yield* TestClock.adjust("1 second");
            return play.root.head().title;
          }),
        );
        assert.include(title, "RuneProfile");
        const { url: now } = router.location();
        assert.strictEqual(now, url, "it changed its own address");

        const { html, adopted } = yield* ssr(App, Router.props(AppRoute));
        assert.include(html, text);
        assert.include(adopted, "/App");
      }),
    );
  });
}
