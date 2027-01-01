import { layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { TestClock } from "effect/testing";
import { Router } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { AppRoute } from "../routes.ts";
import { exampleCompetition } from "../testing/example-site.ts";
import { queriesOn } from "../testing/fake-api.ts";
import { CompetitionPage } from "./competition-page.ts";
import { GetCompetition } from "./queries.ts";
import { millisOf } from "./times.ts";

const props = { route: AppRoute.Competition({ params: { id: "1" } }) };

const siteWith = (answers: Readonly<Record<string, unknown>>) =>
  Layer.mergeAll(
    Router.memory({ routes: AppRoute, url: "/competition/1" }),
    queriesOn(GetCompetition.layer, answers),
  ).pipe(Layer.provideMerge(TestHost.layer()));

layer(siteWith({ "/competitions/1": exampleCompetition }), {
  buildPerTest: true,
})("a competition", (it) => {
  it.effect("has no link or face for who has no RuneProfile", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(CompetitionPage, props);
      yield* play
        .expect(HtmlLocator.role("link", { name: "Example" }))
        .toExist();
      yield* play
        .expect(HtmlLocator.role("link", { name: /Ex Hiscores/ }))
        .toBeAbsent();
      yield* play.expect(Locator.tag("img")).toExist();
      yield* play.click(HtmlLocator.role("button", { name: "Ex Hiscores" }));
      yield* play.expect(Locator.text("No RuneProfile yet")).toExist();
    }),
  );

  it.effect("says who has no numbers, and since when someone counts", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(CompetitionPage, props);
      yield* play
        .expect(Locator.text(/We have no numbers of one player yet/))
        .toExist();
      yield* play.expect(Locator.text("No numbers")).toExist();
      yield* play
        .expect(Locator.text("Counted from 30 December 2026"))
        .toExist();
    }),
  );

  it.effect("starts with what someone gained most", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(CompetitionPage, props);
      yield* play
        .expect(HtmlLocator.role("list", { name: "Gained by Example" }))
        .toHaveText("30K20K");
    }),
  );

  it.effect("has nothing that only staff can do", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(CompetitionPage, props);
      yield* play
        .expect(HtmlLocator.role("button", { name: /Take out|Delete/ }))
        .toBeAbsent();
    }),
  );

  it.effect("is over when its time is, without loading again", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(
        millisOf(exampleCompetition.endsAt) - 2 * 60_000,
      );
      const play = yield* HtmlPlay.make(CompetitionPage, props);
      yield* play.expect(Locator.text("2 minutes left")).toExist();
      yield* TestClock.adjust("3 minutes");
      yield* play.expect(Locator.text("Provisional")).toExist();
      yield* play.expect(Locator.text("Running")).toBeAbsent();
    }),
  );
});

const [first, second, unknown] = exampleCompetition.players;
layer(
  siteWith({
    "/competitions/1": {
      ...exampleCompetition,
      status: "provisional",
      players: [first, { ...second, isConfirmed: true }, unknown],
    },
  }),
)("a provisional result", (it) => {
  it.effect("says whose numbers still have to be checked", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(millisOf(exampleCompetition.endsAt) + 60_000);
      const play = yield* HtmlPlay.make(CompetitionPage, props);
      yield* play.expect(Locator.text("Not checked yet")).toHaveCount(1);
    }),
  );
});

layer(siteWith({}))("a competition that isn't there", (it) => {
  it.effect("says so", () =>
    Effect.gen(function* () {
      const word = { route: AppRoute.Competition({ params: { id: "one" } }) };
      const play = yield* HtmlPlay.make(CompetitionPage, word);
      yield* play.expect(Locator.text("This competition isn't here")).toExist();
    }),
  );
});
