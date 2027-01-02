import { layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { KeyValueStore } from "effect/persistence";
import { Router } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { ClanNotFound } from "@runeprofile/contract/site/errors";

import { App } from "../app.ts";
import { AppRoute } from "../routes.ts";
import { ApiFake } from "../testing/api-fake.ts";
import { FakeAnswers } from "../testing/fake-answers.ts";

const { message } = new ClanNotFound();

const PAGES = {
  "/Nobody": {
    title: "No profile called Nobody",
    field: "Find a player",
    action: "/search/players",
    value: "Nobody",
  },
  "/clan/Nope": {
    title: "No clan called Nope",
    field: "Find a clan",
    action: "/search/clans",
    value: "Nope",
  },
  "/group/Nope": {
    title: "No group called Nope",
    field: "Find a group",
    action: "/search/groups",
    value: "Nope",
  },
  "/a/b/c": {
    title: "Page not found",
    field: "Find a player",
    action: "/search/players",
    value: "",
  },
};

for (const [url, { action, field, title, value }] of Object.entries(PAGES)) {
  const site = Layer.mergeAll(
    Router.memory({ routes: AppRoute, url }),
    FakeAnswers(({ pathname }) =>
      pathname === "/clans/Nope"
        ? Effect.sync(() =>
            Response.json({ code: "ClanNotFound", message }, { status: 404 }),
          )
        : undefined,
    ).pipe(Layer.provideMerge(ApiFake([]))),
    KeyValueStore.layerMemory,
  ).pipe(Layer.provideMerge(TestHost.layer()));

  layer(site)(url, (it) => {
    it.effect("helps to find what someone was looking for", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
        yield* play
          .expect(HtmlLocator.role("heading", { name: title }))
          .toExist();
        yield* play.expect(HtmlLocator.label(field)).toHaveValue(value);
        yield* play.expect(Locator.attr("action", action)).toExist();
      }),
    );
  });
}
