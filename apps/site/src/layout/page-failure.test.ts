import { layer } from "@effect/vitest";
import { Effect, Layer, Ref } from "effect";
import { KeyValueStore } from "effect/persistence";
import { TestClock } from "effect/testing";
import { Router } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { App } from "../app.ts";
import { AppRoute } from "../routes.ts";
import { ApiFake } from "../testing/api-fake.ts";
import { exampleProfile } from "../testing/example-profile.ts";
import { FakeAnswers } from "../testing/fake-answers.ts";

/** The first answer is another one than those after it. */
const siteWhereFirst = (first: Effect.Effect<Response>) =>
  Layer.mergeAll(
    Router.memory({ routes: AppRoute, url: "/Example" }),
    Layer.unwrap(
      Effect.gen(function* () {
        const isFirst = yield* Ref.make(true);
        return FakeAnswers((url) =>
          url.pathname === "/profiles/Example"
            ? Effect.flatMap(Ref.getAndSet(isFirst, false), (isFirst) =>
                isFirst
                  ? first
                  : Effect.sync(() => Response.json(exampleProfile)),
              )
            : undefined,
        );
      }),
    ).pipe(Layer.provideMerge(ApiFake([]))),
    KeyValueStore.layerMemory,
  ).pipe(Layer.provideMerge(TestHost.layer()));

const tryAgain = HtmlLocator.role("button", { name: "Try again" });
const profile = HtmlLocator.role("tab", { name: "Quests" });

const openPage = Effect.gen(function* () {
  const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
  yield* TestClock.adjust("11 seconds");
  return play;
});

layer(siteWhereFirst(Effect.never), { buildPerTest: true })(
  "a page that didn't come",
  (it) => {
    it.effect("comes by itself once they are back online", () =>
      Effect.gen(function* () {
        yield* TestHost.setOnline(false);
        const play = yield* openPage;
        yield* play.expect(Locator.text("Couldn't load this page")).toExist();
        yield* TestHost.setOnline(true);
        yield* play.expect(profile).toExist();
      }),
    );

    it.effect("can be asked for again", () =>
      Effect.gen(function* () {
        const play = yield* openPage;
        yield* play.click(tryAgain);
        yield* play.expect(profile).toExist();
      }),
    );
  },
);

layer(siteWhereFirst(Effect.sync(() => new Response(null, { status: 500 }))))(
  "a page that we couldn't make",
  (it) => {
    it.effect("doesn't blame the connection, and can be asked for again", () =>
      Effect.gen(function* () {
        const play = yield* openPage;
        yield* play.expect(Locator.text("Something went wrong")).toExist();
        yield* play.click(tryAgain);
        yield* play.expect(profile).toExist();
      }),
    );
  },
);
