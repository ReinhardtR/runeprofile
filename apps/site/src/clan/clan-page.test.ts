import { layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { KeyValueStore } from "effect/persistence";
import { Router } from "effect/ui";
import { HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { ClanNotFound } from "@runeprofile/contract/site/errors";

import { App } from "../app.ts";
import { AppRoute } from "../routes.ts";
import { ApiFake } from "../testing/api-fake.ts";
import { FakeAnswers } from "../testing/fake-answers.ts";

const { message } = new ClanNotFound();

const Site = Layer.mergeAll(
  Router.memory({ routes: AppRoute, url: "/clan/The%20Pax" }),
  FakeAnswers((url) =>
    url.pathname === "/clans/The%20Pax"
      ? Effect.sync(() =>
          Response.json({ code: "ClanNotFound", message }, { status: 404 }),
        )
      : undefined,
  ).pipe(Layer.provideMerge(ApiFake([]))),
  KeyValueStore.layerMemory,
).pipe(Layer.provideMerge(TestHost.layer()));

layer(Site)("a clan that nobody is in", (it) => {
  it.effect("isn't found", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
      yield* play.expect(Locator.text("Clan not found")).toExist();
    }),
  );
});
