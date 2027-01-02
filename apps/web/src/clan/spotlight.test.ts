import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import type { Clan } from "@runeprofile/contract/site/clans";

import { DrawScene } from "../scene/player-scene.ts";
import { Spotlight } from "./spotlight.ts";

const clan: Pick<typeof Clan.Type, "name" | "total" | "members"> = {
  name: "Ex Small",
  total: 1,
  members: [
    {
      username: "Example",
      accountType: { id: 0, key: "normal", name: "Normal" },
      perks: null,
      clan: { name: "Ex Small", rank: 126, icon: -4, title: "Owner" },
    },
  ],
};
const props = { name: "Ex Small", clan, heading: "h1" } as const;
const leaders = HtmlLocator.role("list", { name: "Clan leadership" });

describe("the spotlight of a clan", () => {
  it.effect("shows the leaders in a week without anything special", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(Spotlight, { ...props, moments: [] });
      scene.keepPending("atlas").expectMount(
        DrawScene({
          username: "Example",
          backdrop: undefined,
          isAnimating: true,
          framing: "wide",
        }),
      );
      scene.expect(leaders).toExist();
      scene
        .expect(HtmlLocator.role("button", { name: "Show Example, Owner" }))
        .toExist();
      scene
        .expect(Locator.attr("src", "/api/profiles/models/Example/face"))
        .toBeAbsent();
    }),
  );

  it.effect("waits until it knows whether there was", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(Spotlight, props);
      scene.keepPending("atlas");
      scene.expect(leaders).toBeAbsent();
      scene.expect(Locator.text("Example")).toBeAbsent();
    }),
  );
});
