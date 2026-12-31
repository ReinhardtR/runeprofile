import { layer } from "@effect/vitest";
import { Effect, Exit, Layer, Schema } from "effect";
import { KeyValueStore } from "effect/persistence";
import { Router } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";
import { expect, vi } from "vitest";

import { App } from "./app.ts";
import { ReloadForCode } from "./browser/page.ts";
import { AppRoute } from "./routes.ts";
import { ApiFake } from "./testing/api-fake.ts";

vi.mock("./info/guide-page.ts", () => {
  throw new Error("Failed to fetch dynamically imported module");
});

vi.mock("./info/aliases-page.ts", () => ({
  AliasesPage: Html.component({
    name: "AliasesPage",
    model: Schema.Null,
    message: Schema.Never,
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: () => {
      throw new Error("A mistake of ours");
    },
  }),
}));

const appAt = (url: string) =>
  Layer.mergeAll(
    Router.memory({ routes: AppRoute, url }),
    ApiFake([]),
    KeyValueStore.layerMemory,
  ).pipe(Layer.provideMerge(TestHost.layer()));

const link = (name: string) => HtmlLocator.role("link", { name });

layer(appAt("/info/guide"))("a page whose code can't be loaded", (it) => {
  it.effect("reloads, and can be tried again", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
      yield* play.expectMount(ReloadForCode());
      yield* play.expect(link("Try again")).toExist();
    }),
  );
});

layer(appAt("/info/alias"), { buildPerTest: true })(
  "a page that breaks",
  (it) => {
    it.effect("doesn't reload, and can be tried again", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
        const reload = yield* Effect.exit(play.expectMount(ReloadForCode()));
        expect(Exit.isFailure(reload)).toBe(true);
        yield* play.expect(link("Try again")).toExist();
      }),
    );

    it.effect("12454: gets away with links that work without the app", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
        yield* play
          .expect(link("Try again"))
          .toHaveAttribute("rel", "external");
        yield* play
          .expect(link("Home Teleport"))
          .toHaveAttribute("rel", "external");
      }),
    );
  },
);
