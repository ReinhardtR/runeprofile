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
import { DrawGroup } from "./group/group-scene.ts";
import { AppRoute } from "./routes.ts";
import { DrawScene } from "./scene/player-scene.ts";
import { exampleSite } from "./testing/example-site.ts";
import { fakeApi } from "./testing/fake-api.ts";

const gone = vi.hoisted(() => () => {
  throw new Error("Failed to fetch dynamically imported module");
});
vi.mock("./info/guide-page.ts", gone);
vi.mock("./search/search-dialog.ts", gone);
vi.mock("./scene/group-stage.ts", gone);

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
    fakeApi(exampleSite),
    KeyValueStore.layerMemory,
  ).pipe(Layer.provideMerge(TestHost.layer()));

const link = (name: string | RegExp) => HtmlLocator.role("link", { name });
const button = (name: string | RegExp) => HtmlLocator.role("button", { name });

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

layer(appAt("/legal/terms"))("a search whose code can't be loaded", (it) => {
  it.effect("says so once it's opened, and can be closed", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
      yield* play.expect(link("Try again")).toHaveCount(0);

      yield* play.click(button(/Search/));
      yield* play.expectMount(ReloadForCode());
      yield* play.expect(link("Try again")).toExist();

      yield* play.click(button("Close"));
      yield* play.expect(link("Try again")).toHaveCount(0);
    }),
  );
});

layer(appAt("/group/Example"))("a group whose code can't be loaded", (it) => {
  it.effect("says so, next to the names", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
      yield* play.mounted(DrawGroup, undefined);
      yield* play.expectMount(ReloadForCode());
      yield* play.expect(link("Try again")).toExist();
      yield* play.expect(link(/Example/)).toExist();
    }),
  );
});

layer(appAt("/Example"))("a player whose code can't be loaded", (it) => {
  it.effect("says so, under their name", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
      yield* play.expect(link("Try again")).toHaveCount(0);
      yield* play.mounted(DrawScene, undefined);
      yield* play.expectMount(ReloadForCode());
      yield* play.expect(link("Try again")).toExist();
      yield* play
        .expect(HtmlLocator.role("heading", { name: "Example" }))
        .toExist();
    }),
  );
});
