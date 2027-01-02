import { layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { KeyValueStore } from "effect/persistence";
import { Router } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { App } from "../app.ts";
import { AppRoute } from "../routes.ts";
import { exampleSite } from "../testing/example-site.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { leaving } from "../testing/leaving.ts";

const page = Layer.mergeAll(
  Router.memory({ routes: AppRoute, url: "/Example/progress?view=log" }),
  fakeApi(exampleSite),
  KeyValueStore.layerMemory,
).pipe(Layer.provideMerge(TestHost.layer()));

const day = HtmlLocator.role("button", { name: /10 Dec 2026: 1 new/ });

layer(page)("a day of the calendar", (it) => {
  it.effect("tells what was new until the mouse leaves", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
      const tip = Locator.text("+1 new");
      yield* play.fire(day, "pointerenter", { pointerType: "mouse" });
      yield* play.expect(tip).toExist();
      yield* play.fire(leaving(day), "pointerleave");
      yield* play.expect(tip).toBeAbsent();
    }),
  );
});
