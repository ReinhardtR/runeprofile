import { assert, layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { examplePlayer } from "../testing/example-activities.ts";
import { queriesOn } from "../testing/fake-api.ts";
import { Members } from "./members.ts";
import { GetClanMembers } from "./queries.ts";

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

const siteWith = (members: ReadonlyArray<ReturnType<typeof member>>) =>
  queriesOn(GetClanMembers.layer, {
    "/clans/The%20Pax/members": { members },
  }).pipe(Layer.provideMerge(TestHost.layer()));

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
