import { assert, it } from "@effect/vitest";
import { Effect } from "effect";

import { freshSite } from "./site.ts";

it.live("an address can have capitals", () =>
  Effect.gen(function* () {
    const site = yield* freshSite();
    const { status, headers } = yield* site.get("/Info/Guide?from=discord");
    assert.strictEqual(status, 301);
    assert.strictEqual(
      headers.get("location"),
      "https://site.test/info/guide?from=discord",
    );
  }),
);
