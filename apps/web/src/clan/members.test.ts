import { assert, layer } from "@effect/vitest";
import { Array, Effect, Layer } from "effect";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { examplePlayer } from "../testing/example-activities.ts";
import { BROKEN, queriesOn } from "../testing/fake-api.ts";
import { Members } from "./members.ts";
import { GetClanMembers, GetMembersWithoutProfile } from "./queries.ts";

const WIDEST = "WWWWWWWWWWWW";

const member = (username: string, title: "Owner" | "Recruit", pays = false) => {
  const rank = title === "Owner" ? 126 : 0;
  return {
    ...examplePlayer,
    username,
    perks: pays ? examplePlayer.perks : null,
    clan: { name: "The Pax", rank, icon: rank, title },
  };
};

const siteWith = (
  members: ReadonlyArray<ReturnType<typeof member>>,
  others: unknown = { takenAt: null, members: [] },
) =>
  queriesOn(
    Layer.mergeAll(GetClanMembers.layer, GetMembersWithoutProfile.layer),
    {
      "/clans/The%20Pax/members": { members },
      "/clans/The%20Pax/without-profile": others,
    },
  ).pipe(Layer.provideMerge(TestHost.layer()));

layer(
  siteWith([
    member("Ex Owner", "Owner"),
    member("Ex Ant", "Recruit"),
    member("ex bee", "Recruit", true),
    member("Ex Ace", "Recruit", true),
    member("Ex Cat", "Recruit"),
  ]),
)("who supports us", (it) => {
  it.effect("comes first within their rank", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Members, { name: "The Pax" });
      const links = Locator.all(play.root.container, Locator.tag("a"));
      assert.deepStrictEqual(
        links.map(
          (link) =>
            Locator.textOf(link).match(/ex (owner|ace|bee|ant|cat)/i)?.[0],
        ),
        ["Ex Owner", "Ex Ace", "ex bee", "Ex Ant", "Ex Cat"],
      );
    }),
  );
});

layer(siteWith([member(WIDEST, "Owner")]))("the members of a clan", (it) => {
  it.effect("can be read in full where a name is cut", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Members, { name: "The Pax" });
      yield* play
        .expect(HtmlLocator.role("link", { name: RegExp(WIDEST) }))
        .toExist();
      yield* play.expect(Locator.attr("title", WIDEST)).toHaveCount(1);
    }),
  );
});

const OTHERS = HtmlLocator.role("heading", { name: /^No RuneProfile yet/ });
const nameOf = (name: string | RegExp) => HtmlLocator.role("button", { name });
const newcomers = (amount: number) => ({
  takenAt: "2026-12-30T10:00:00.000Z",
  members: Array.makeBy(amount, (n) => ({
    name: `Newcomer ${n + 101}`,
    icon: n === 0 ? null : 10,
    title: n === 0 ? null : "Recruit",
  })),
});

layer(siteWith([member("Ex Ant", "Recruit")], newcomers(70)), {
  buildPerTest: true,
})("the members without a profile", (it) => {
  it.effect("come after the others, a part at a time, without a link", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Members, { name: "The Pax" });
      yield* play.expect(OTHERS).toHaveAccessibleName("No RuneProfile yet 70");
      yield* play
        .expect(
          Locator.text(
            "On the clan's member list in the game on 30 December 2026.",
          ),
        )
        .toExist();
      yield* play.expect(nameOf(/Newcomer/)).toHaveCount(60);
      yield* play.expect(HtmlLocator.role("link")).toHaveCount(1);
      yield* play.click(nameOf("Show more (10)"));
      yield* play.expect(nameOf(/Newcomer/)).toHaveCount(70);
    }),
  );

  it.effect("are found by a search, also those that don't show yet", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Members, { name: "The Pax" });
      const search = HtmlLocator.role("searchbox");
      yield* play.type(search, "newcomer 170");
      yield* play.expect(nameOf(/Newcomer 170$/)).toExist();
      yield* play.expect(HtmlLocator.role("link")).toHaveCount(0);
      yield* play.expect(Locator.text("No member by that name")).toHaveCount(0);

      yield* play.type(search, "ant");
      yield* play.expect(HtmlLocator.role("link")).toHaveCount(1);
      yield* play.expect(OTHERS).toHaveCount(0);

      yield* play.type(search, "nobody");
      yield* play.expect(Locator.text("No member by that name")).toExist();
    }),
  );

  it.effect("say why they have no link, also to a keyboard", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Members, { name: "The Pax" });
      const open = Locator.attr("data-popup-open");
      yield* play.expect(open).toHaveCount(0);
      yield* play.focus(nameOf(/Newcomer 102$/));
      yield* play.expect(open).toHaveText(/Newcomer 102$/);
      yield* play.expect(Locator.text("No RuneProfile yet")).toExist();
    }),
  );
});

layer(siteWith([member("Ex Ant", "Recruit")], BROKEN))(
  "a clan whose others can't be loaded",
  (it) => {
    it.effect("still shows who has a profile", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(Members, { name: "The Pax" });
        yield* play.expect(HtmlLocator.role("link")).toHaveCount(1);
        yield* play
          .expect(
            Locator.text("Couldn't load the members without a RuneProfile"),
          )
          .toExist();
      }),
    );
  },
);

layer(
  siteWith([member("Ex Ant", "Recruit")], {
    ...newcomers(1),
    members: [],
  }),
)("a clan where everyone has a profile", (it) => {
  it.effect("has nothing below them", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Members, { name: "The Pax" });
      yield* play.expect(OTHERS).toHaveCount(0);
    }),
  );
});
