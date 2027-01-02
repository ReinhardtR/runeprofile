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
import { PAGES } from "./pages.ts";

// The first page loads the code of the whole site, slow on a busy machine.
vi.setConfig({ testTimeout: 30_000 });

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
        const isNamed = title !== "RuneProfile";
        assert.include(title, "RuneProfile");
        assert.strictEqual(isNamed, page !== "Home", title);
        const { url: now } = router.location();
        assert.strictEqual(now, url, "it changed its own address");

        const { html, adopted } = yield* ssr(App, Router.props(AppRoute));
        assert.include(html, text);
        // Customize says "Loading" until the browser knows who it is.
        const titles = html.match(/<h1.*?<\/h1>/gs) ?? [];
        const once = text === "Loading" ? 0 : 1;
        assert.lengthOf(titles, once);
        assert.lengthOf(html.match(/<main/g) ?? [], once);
        if (page === "Home") assert.include(titles[0], "RuneProfile");
        assert.include(adopted, "/App");
      }),
    );
  });
}
