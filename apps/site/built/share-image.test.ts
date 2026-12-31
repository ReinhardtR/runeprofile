import { assert, it } from "@effect/vitest";
import { Effect } from "effect";

import { exampleProfile } from "../src/testing/example-profile.ts";
import { freshSite } from "./site.ts";

it.live("draws the picture of a profile with all its icons", () =>
  Effect.gen(function* () {
    const site = yield* freshSite({
      "/profiles/Example": {
        ...exampleProfile,
        combatAchievementTierReached: 6,
      },
    });
    const { status, headers } = yield* site.get("/og/Example.png");
    assert.strictEqual(status, 200);
    assert.strictEqual(headers.get("content-type"), "image/png");
    assert.deepStrictEqual(site.logged, []);
  }),
);
