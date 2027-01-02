import { layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { TestClock } from "effect/testing";
import { Router } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { AppRoute } from "../routes.ts";
import { exampleCompetition, exampleSite } from "../testing/example-site.ts";
import { pageOn } from "../testing/fake-api.ts";
import { CompetitionPage } from "./competition-page.ts";
import { GetCompetition } from "./queries.ts";
import { millisOf } from "./times.ts";

const props = { route: AppRoute.Competition({ params: { id: "1" } }) };

const siteWith = (answers: Readonly<Record<string, unknown>>) =>
  Layer.mergeAll(
    Router.memory({ routes: AppRoute, url: "/competition/1" }),
    pageOn(GetCompetition.layer, answers),
  ).pipe(Layer.provideMerge(TestHost.layer()));

layer(siteWith({ "/competitions/1": exampleCompetition }), {
  buildPerTest: true,
})("a competition", (it) => {
  it.effect("has no link or face for who has no RuneProfile", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(CompetitionPage, props);
      // On top of the page, below that, and in the ranking.
      yield* play
        .expect(HtmlLocator.role("link", { name: "Example" }))
        .toHaveCount(3);
      yield* play
        .expect(HtmlLocator.role("link", { name: /Ex Hiscores/ }))
        .toBeAbsent();
      yield* play.expect(Locator.tag("img")).toExist();
      yield* play.click(HtmlLocator.role("button", { name: "Ex Hiscores" }));
      yield* play.expect(Locator.text("No RuneProfile yet")).toExist();
    }),
  );

  it.effect("shows who is picked from the first places", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(CompetitionPage, props);
      yield* play.expect(Locator.text("In the lead")).toExist();
      yield* play.click(
        HtmlLocator.role("button", { name: "Show Ex Hiscores, 2nd" }),
      );
      yield* play.expect(Locator.text("In the lead")).toBeAbsent();
      yield* play.expect(Locator.text("No RuneProfile yet")).toExist();
    }),
  );

  it.effect("says how far someone is behind", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(CompetitionPage, props);
      yield* play.expect(Locator.text("40K behind Example")).toHaveCount(1);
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
      yield* play.expect(Locator.text("Not final yet")).toExist();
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

const metrics = ["Attack", "Strength", "Defence", "Ranged", "Magic", "Mining"];
const whatCounts = HtmlLocator.role("button", {
  name: `What counts: ${metrics.join(", ")}`,
});
layer(
  siteWith({
    "/competitions/1": {
      ...exampleCompetition,
      metrics,
      players: [{ ...first, gains: [10, 20, 30, 40, 50, 0] }],
    },
  }),
)("more than four gains of a player", (it) => {
  it.effect("show when someone asks for them", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(CompetitionPage, props);
      const gains = play.expect(
        HtmlLocator.role("list", { name: "Gained by Example" }),
      );
      yield* gains.toHaveText("50403020+1");
      yield* play.click(
        HtmlLocator.role("button", { name: "Show 1 more of Example" }),
      );
      yield* gains.toHaveText("5040302010Less");
    }),
  );

  it.effect("say what the icons are when someone asks for that", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(CompetitionPage, props);
      const names = play.expect(
        Locator.inside(Locator.attr("data-open"), Locator.text("Mining")),
      );
      yield* names.toBeAbsent();
      yield* play.click(whatCounts);
      yield* names.toExist();
    }),
  );
});

const kills = [3, 1].map((gained, index) => ({
  ...first,
  username: `Ex ${index}`,
  gained,
  gains: [gained],
}));
layer(
  siteWith({
    "/competitions/1": {
      ...exampleCompetition,
      metrics: ["Nex"],
      players: kills,
    },
  }),
)("a competition in kills", (it) => {
  it.effect("has one kill, and not one kills", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(CompetitionPage, props);
      yield* play.expect(Locator.text("3 kills")).toExist();
      yield* play.expect(Locator.text("1 kill")).toExist();
      yield* play.expect(Locator.text("1 kills")).toBeAbsent();
    }),
  );
});

for (const [name, players, said, unsaid] of [
  ["one who won", [first, second], "Winner", "One of the winners"],
  [
    "two who won",
    [first, { ...second, rank: 1 }],
    "One of the winners",
    "Winner",
  ],
  ["nobody", [], "Nobody took part", "Nobody gained anything."],
] as const) {
  layer(
    siteWith({
      "/competitions/1": {
        ...exampleCompetition,
        status: "final",
        total: players.length,
        unknown: 0,
        players,
      },
    }),
  )(`a final result with ${name}`, (it) => {
    it.effect("says so", () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(millisOf(exampleCompetition.endsAt) + 60_000);
        const play = yield* HtmlPlay.make(CompetitionPage, props);
        yield* play.expect(Locator.text(said)).toExist();
        yield* play.expect(Locator.text(unsaid)).toBeAbsent();
      }),
    );
  });
}

layer(
  siteWith({
    ...exampleSite,
    "/competitions/1": {
      ...exampleCompetition,
      status: "planned",
      total: 0,
      totalGained: 0,
      unknown: 0,
      players: [],
    },
  }),
)("a competition that has to start", (it) => {
  it.effect("counts down, and says who takes part", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(
        millisOf(exampleCompetition.startsAt) - 50 * 60 * 60_000,
      );
      const play = yield* HtmlPlay.make(CompetitionPage, props);
      yield* TestClock.adjust("1 second");
      yield* play
        .expect(Locator.text(/^Everyone in The Pax takes part/))
        .toExist();
      yield* play
        .expect(HtmlLocator.role("link", { name: /^Example/ }))
        .toExist();
      yield* play
        .expect(HtmlLocator.role("button", { name: "Ex Newcomer" }))
        .toExist();
      yield* play
        .expect(HtmlLocator.role("list", { name: "Ranking" }))
        .toBeAbsent();
    }),
  );
});
