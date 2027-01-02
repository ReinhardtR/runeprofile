import { assert, layer, vi } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { KeyValueStore } from "effect/persistence";
import { Router } from "effect/ui";
import { HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { ClanNotFound } from "@runeprofile/contract/site/errors";

import { App } from "../app.ts";
import { AppRoute } from "../routes.ts";
import { exampleSite } from "../testing/example-site.ts";
import { FakeAnswers } from "../testing/fake-answers.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { PAGES } from "../testing/pages.ts";

const { Clan, Competition, Terms } = PAGES;

const siteAt = (
  [url]: (typeof PAGES)[keyof typeof PAGES],
  answer: Parameters<typeof FakeAnswers>[0],
) =>
  Layer.mergeAll(
    Router.memory({ routes: AppRoute, url }),
    FakeAnswers(answer).pipe(Layer.provideMerge(fakeApi(exampleSite))),
    KeyValueStore.layerMemory,
  ).pipe(Layer.provideMerge(TestHost.layer()));

const { message } = new ClanNotFound();
const WithoutClan = siteAt(Clan, ({ pathname }) =>
  pathname === "/clans/The%20Pax"
    ? Effect.sync(() =>
        Response.json({ code: "ClanNotFound", message }, { status: 404 }),
      )
    : undefined,
);

layer(WithoutClan)("a clan that nobody is in", (it) => {
  it.effect("isn't found", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
      yield* play.expect(Locator.text("No clan called The Pax")).toExist();
    }),
  );
});

const asked: string[] = [];
const ElsewhereOnSite = siteAt(Terms, ({ pathname }) => {
  asked.push(pathname);
  return undefined;
});

layer(ElsewhereOnSite)("a link to a clan", (it) => {
  it.effect("asks for what the clan did as soon as it's pointed at", () =>
    Effect.gen(function* () {
      yield* HtmlPlay.make(App, Router.props(AppRoute));
      const router = yield* Router.Router;
      const [url] = Clan;
      yield* router.intent(url);
      yield* TestHost.settle;
      assert.include(asked, "/clans/The%20Pax/activities");
      assert.include(asked, "/clans/The%20Pax/competitions");
    }),
  );

  it.effect("so does one to a competition", () =>
    Effect.gen(function* () {
      yield* HtmlPlay.make(App, Router.props(AppRoute));
      const router = yield* Router.Router;
      const [url] = Competition;
      yield* router.intent(url);
      yield* Effect.promise(() => vi.dynamicImportSettled());
      yield* TestHost.settle;
      assert.include(asked, "/competitions/1");
    }),
  );
});
