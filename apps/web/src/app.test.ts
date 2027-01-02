import { assert, layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { KeyValueStore } from "effect/persistence";
import { Router } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { App } from "./app.ts";
import { AppRoute } from "./routes.ts";
import { ApiFake } from "./testing/api-fake.ts";
import { exampleProfile } from "./testing/example-profile.ts";

const appAt = (url: string) =>
  Layer.mergeAll(
    Router.memory({ routes: AppRoute, url }),
    ApiFake([exampleProfile]),
    KeyValueStore.layerMemory,
  ).pipe(Layer.provideMerge(TestHost.layer()));

const tab = (name: string) => HtmlLocator.role("tab", { name });

layer(appAt("/Example"), { buildPerTest: true })("a profile", (it) => {
  it.effect("shows the player, and their quests after picking that tab", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
      assert.strictEqual(play.root.head().title, "Example | RuneProfile");
      yield* play
        .expect(HtmlLocator.role("heading", { name: "Barrows Chests" }))
        .toExist();

      yield* play.click(tab("Quests"));
      yield* play.expect(Locator.text("Cook's Assistant")).toExist();
    }),
  );

  it.effect("goes back to the tab before this one", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
      yield* play.click(tab("Quests"));
      yield* play.click(tab("Achievement Diaries"));

      const router = yield* Router.Router;
      yield* router.back;
      yield* play
        .expect(tab("Quests"))
        .toHaveAttribute("aria-selected", "true");
    }),
  );
});

layer(appAt("/Example"), { buildPerTest: true })("Ctrl+K", (it) => {
  it.effect("opens the page to search on, once", () =>
    Effect.gen(function* () {
      const router = yield* Router.Router;
      const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
      const field = HtmlLocator.role("combobox");
      yield* play.press("k", { ctrl: true });
      yield* play.expect(field).toExist();
      assert.strictEqual(router.location().url, "/search/players");

      yield* play.press("k", { ctrl: true });
      assert.strictEqual(router.location().url, "/search/players");
      yield* router.back;
      yield* play.expect(tab("Quests")).toExist();
    }),
  );
});

const notFound = (name: string) =>
  HtmlLocator.role("heading", { name: `No profile called ${name}` });

layer(appAt("/Nobody"), { buildPerTest: true })("an unknown player", (it) => {
  it.effect("says so, and searches for the name from there", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
      yield* play.expect(notFound("Nobody")).toExist();
      yield* play
        .expect(HtmlLocator.label("Find a player"))
        .toHaveAttributes({ name: "q", value: "Nobody" });
      yield* play
        .expect(HtmlLocator.role("search"))
        .toHaveAttribute("action", AppRoute.SearchPlayers.href());
    }),
  );
});

layer(appAt("/%20"), { buildPerTest: true })("a blank name", (it) => {
  it.effect("is an unknown player too", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
      yield* play.expect(notFound("that")).toExist();
    }),
  );
});
