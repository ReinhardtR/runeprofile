import { assert, it } from "@effect/vitest";
import { Array, Effect } from "effect";
import { HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import { repeatedActivities } from "../testing/example-activities.ts";
import { PlayerDay } from "./player-day.ts";

const activities = repeatedActivities({ days: 1, perDay: 1 });

it.effect("a day starts with the face of the player, once they are near", () =>
  Effect.gen(function* () {
    assert(Array.isReadonlyArrayNonEmpty(activities));
    const scene = yield* HtmlScene.make(PlayerDay, { activities });
    scene.keepPending("atlas");
    const face = Locator.attr("src", "/api/profiles/models/Example/face");
    scene.expect(face).toHaveCount(1);
    scene.expect(face).toHaveAttributes({ alt: "", loading: "lazy" });
  }),
);
