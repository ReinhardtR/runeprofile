import { assert, layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { KeyValueStore } from "effect/persistence";
import { Router } from "effect/ui";
import { HtmlServer } from "effect/ui/html";

import { App } from "../app.ts";
import { AppRoute } from "../routes.ts";
import { exampleSite } from "../testing/example-site.ts";
import { BROKEN, fakeApi } from "../testing/fake-api.ts";
import { PAGES } from "../testing/pages.ts";

const [url] = PAGES.Home;
const Site = Layer.mergeAll(
  Router.memory({ routes: AppRoute, url }),
  fakeApi({ ...exampleSite, "/metrics": BROKEN }),
  KeyValueStore.layerMemory,
);

layer(Site)("the front page without its numbers", (it) => {
  it.effect("doesn't say that there are none", () =>
    Effect.gen(function* () {
      const { html } = yield* HtmlServer.renderToHtml(
        App,
        Router.props(AppRoute),
      );
      assert.match(html, /\bProfiles</);
      assert.notMatch(html, />0</);
    }),
  );
});
