import { it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import { repeatedActivities } from "../testing/example-activities.ts";
import { PlayerDay } from "./player-day.ts";

const [first] = repeatedActivities({ days: 1, perDay: 1 });

it.effect("a day starts with the face of the player, once they are near", () =>
  Effect.gen(function* () {
    const activity = {
      ...first!,
      account: { ...first!.account, username: "Ex Iron" },
    };
    const scene = yield* HtmlScene.make(PlayerDay, { activities: [activity] });
    scene.keepPending("atlas");
    const face = Locator.attr("src", "/api/profiles/models/Ex%20Iron/face");
    scene.expect(face).toHaveCount(1);
    scene.expect(face).toHaveAttributes({ alt: "", loading: "lazy" });
  }),
);
