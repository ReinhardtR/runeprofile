import { layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { examplePlayer } from "../testing/example-activities.ts";
import { queriesOn } from "../testing/fake-api.ts";
import { Members } from "./members.ts";
import { GetClanMembers } from "./queries.ts";

const WIDEST = "WWWWWWWWWWWW";

const members = [
  {
    ...examplePlayer,
    username: WIDEST,
    clan: { name: "The Pax", rank: 126, icon: 126, title: "Owner" },
  },
];

const site = queriesOn(GetClanMembers.layer, {
  "/clans/The%20Pax/members": { members },
}).pipe(Layer.provideMerge(TestHost.layer()));

layer(site)("the members of a clan", (it) => {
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
