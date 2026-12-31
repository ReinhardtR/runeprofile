import { layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { KeyValueStore } from "effect/persistence";
import { TestClock } from "effect/testing";
import { Router } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { App } from "../app.ts";
import { AppRoute } from "../routes.ts";
import { examplePlayer } from "../testing/example-activities.ts";
import { exampleProfile } from "../testing/example-profile.ts";
import { BROKEN, fakeApi } from "../testing/fake-api.ts";

const siteWhere = (found: unknown) =>
  Layer.mergeAll(
    Router.memory({ routes: AppRoute, url: "/Example" }),
    KeyValueStore.layerMemory,
    fakeApi({
      "/profiles/Example": exampleProfile,
      "/profiles/Example/activities": {
        activities: [],
        nextCursor: null,
        hasMore: false,
      },
      "/profiles": found,
    }),
  ).pipe(Layer.provideMerge(TestHost.layer()));

const search = HtmlLocator.role("dialog", { name: "Search for a player" });
const sheet = HtmlLocator.role("dialog", { name: "Activities" });
const button = (name: string) => HtmlLocator.role("button", { name });

const searchFor = (query: string) =>
  Effect.gen(function* () {
    const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
    yield* play.press("k", { ctrl: true });
    yield* play.type(HtmlLocator.label("Username"), query);
    yield* TestClock.adjust("1 second");
    return play;
  });

layer(siteWhere([examplePlayer]), {
  buildPerTest: true,
})("the search", (it) => {
  it.effect("goes to who was picked, and closes", () =>
    Effect.gen(function* () {
      const play = yield* searchFor("exa");
      yield* play.click(HtmlLocator.role("option", { name: /^Example/ }));
      yield* play.expect(search).toBeAbsent();
    }),
  );

  it.effect("closes without the sheet it opened over", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
      yield* play.click(button("Open Activities panel"));
      yield* play.press("k", { ctrl: true });
      yield* play.expect(search).toExist();
      yield* play.press("k", { ctrl: true, editable: true, modal: true });
      yield* play.expect(search).toBeAbsent();
      yield* play.expect(sheet).toExist();
    }),
  );
});

layer(siteWhere([]), { buildPerTest: true })("a name nobody has", (it) => {
  it.effect("is not found", () =>
    Effect.gen(function* () {
      const play = yield* searchFor("nobody");
      yield* play.expect(Locator.text("No results found.")).toExist();
    }),
  );
});

layer(siteWhere(BROKEN), { buildPerTest: true })("a broken search", (it) => {
  it.effect.fails("doesn't say that nobody has that name", () =>
    Effect.gen(function* () {
      const play = yield* searchFor("exa");
      yield* play.expect(Locator.text("No results found.")).toBeAbsent();
    }),
  );
});
