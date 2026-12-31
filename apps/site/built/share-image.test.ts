import { assert, it } from "@effect/vitest";
import { Array, Effect, Struct } from "effect";
import { Response } from "miniflare";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { exampleProfile } from "../src/testing/example-profile.ts";
import { freshSite } from "./site.ts";

const MODEL = join(
  import.meta.dirname,
  "../src/assets/default-player-model.glb",
);

it.live("draws the picture of a profile with all its icons", () =>
  Effect.gen(function* () {
    const site = yield* freshSite({
      "/profiles/Example": Struct.assign(exampleProfile, {
        combatAchievementTierReached: 6,
      }),
    });
    const { status, headers } = yield* site.get("/og/Example.png");
    assert.strictEqual(status, 200);
    assert.strictEqual(headers.get("content-type"), "image/png");
    assert.deepStrictEqual(site.logged, []);
  }),
);

it.live("draws a picture for everyone who asks at the same time", () =>
  Effect.gen(function* () {
    const model = readFileSync(MODEL);
    const site = yield* freshSite({
      "/profiles/models/Example": new Response(model),
    });
    const responses = yield* Effect.all(
      Array.replicate(site.get("/og/Example.png"), 3),
      { concurrency: "unbounded" },
    );
    assert.deepStrictEqual(
      responses.map(({ status }) => status),
      [200, 200, 200],
    );
    assert.deepStrictEqual(site.logged, []);
  }),
);

it.live("doesn't find a picture for a name that nobody can have", () =>
  Effect.gen(function* () {
    const site = yield* freshSite();
    const { status } = yield* site.get("/og/A%20name%20too%20long.png");
    assert.strictEqual(status, 404);
    assert.deepStrictEqual(site.logged, []);
  }),
);
