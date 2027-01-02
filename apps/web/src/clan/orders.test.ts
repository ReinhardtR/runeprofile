import { layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { KeyValueStore } from "effect/persistence";
import { TestClock } from "effect/testing";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";

import { GetItemAtlas } from "../api/item-atlas.ts";
import { Models } from "../api/models.ts";
import { PreloadPlayer } from "../scene/preload-player.ts";
import { examplePlayer } from "../testing/example-activities.ts";
import { queriesOn } from "../testing/fake-api.ts";
import { Spotlight } from "./spotlight.ts";

const members = ["Example", "Example 2", "Example 3"].map((username) => ({
  ...examplePlayer,
  username,
  clan: { name: "The Pax", rank: 126, icon: 126, title: "Owner" },
}));

const site = Layer.mergeAll(
  queriesOn(Layer.mergeAll(GetItemAtlas.layer, Models.layer), {}),
  PreloadPlayer.toLayer(({ username }) =>
    Effect.sleep(username === "Example 2" ? "5 seconds" : "1 second"),
  ),
  KeyValueStore.layerMemory,
).pipe(Layer.provideMerge(TestHost.layer()));

const cell = (username: string) =>
  HtmlLocator.role("button", { name: `Show ${username}, Owner` });

layer(site)("the spotlight of a clan", (it) => {
  it.effect("shows who was picked last, not who took longest to load", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Spotlight, {
        name: "The Pax",
        clan: { name: "The Pax", total: members.length, members },
        moments: [],
        heading: "h1",
      });
      yield* play.click(cell("Example 2"));
      yield* play.click(cell("Example 3"));
      yield* TestClock.adjust("10 seconds");
      yield* play
        .expect(cell("Example 3"))
        .toHaveAttribute("aria-pressed", "true");
    }),
  );
});
