import { assert, it } from "@effect/vitest";
import { Effect } from "effect";

import { exampleProfile } from "../src/testing/example-profile.ts";
import { freshSite } from "./site.ts";

const ADDRESSES = {
  "/Info/Guide?from=discord": "/info/guide?from=discord",
  "/Clan/The%20Pax/?tab=members&x=a%20b": "/clan/The%20Pax?tab=members&x=a%20b",
  "/OG/Example.png?v=2": "/og/Example.png?v=2",
};

for (const [address, location] of Object.entries(ADDRESSES)) {
  it.live(`${address} is ${location}`, () =>
    Effect.gen(function* () {
      const site = yield* freshSite();
      const { status, headers } = yield* site.get(address);
      assert.strictEqual(status, 301);
      assert.strictEqual(
        headers.get("location"),
        `https://site.test${location}`,
      );
      const page = yield* site.get(location);
      assert.strictEqual(page.status, 200);
    }),
  );
}

it.live("a player can be called Clan", () =>
  Effect.gen(function* () {
    const site = yield* freshSite({ "/profiles/Clan": exampleProfile });
    const { status } = yield* site.get("/Clan");
    assert.strictEqual(status, 200);
  }),
);
