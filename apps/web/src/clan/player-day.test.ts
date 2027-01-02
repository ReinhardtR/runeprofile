import { assert, layer } from "@effect/vitest";
import { Array, Effect, Layer } from "effect";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { GetItemAtlas } from "../api/item-atlas.ts";
import { repeatedActivities } from "../testing/example-activities.ts";
import { queriesOn } from "../testing/fake-api.ts";
import { TAP } from "../testing/tap.ts";
import { PlayerDay } from "./player-day.ts";

const activities = repeatedActivities({ days: 1, perDay: 1 });

const site = queriesOn(GetItemAtlas.layer, {}).pipe(
  Layer.provideMerge(TestHost.layer()),
);

layer(site)("a day", (it) => {
  it.effect("starts with the face of the player, once they are near", () =>
    Effect.gen(function* () {
      assert(Array.isReadonlyArrayNonEmpty(activities));
      const play = yield* HtmlPlay.make(PlayerDay, { activities });
      const face = Locator.attr("src", "/api/profiles/models/Example/face");
      yield* play.expect(face).toHaveCount(1);
      yield* play.expect(face).toHaveAttributes({ alt: "", loading: "lazy" });
    }),
  );

  it.effect("tells a finger what happened, with a link to the wiki", () =>
    Effect.gen(function* () {
      assert(Array.isReadonlyArrayNonEmpty(activities));
      const play = yield* HtmlPlay.make(PlayerDay, { activities });
      const wiki = HtmlLocator.role("link", { name: "Open on the wiki" });
      yield* play.expect(wiki).toBeAbsent();
      yield* play.fire(
        HtmlLocator.role("link", { name: /Abyssal orphan/ }),
        "click",
        TAP,
      );
      yield* play
        .expect(wiki)
        .toHaveAttribute(
          "href",
          "https://oldschool.runescape.wiki/w/Abyssal_orphan",
        );
    }),
  );
});
