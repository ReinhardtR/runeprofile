import { assert, it } from "@effect/vitest";
import { Array, Effect } from "effect";

import { PAGES } from "../src/testing/pages.ts";
import { freshSite } from "./site.ts";

for (const [page, [path, text]] of Object.entries(PAGES)) {
  it.live(`${page} for visitors who come together`, () =>
    Effect.gen(function* () {
      const site = yield* freshSite();
      const visit = Effect.map(site.get(path), ({ status, body }) => ({
        status,
        // What comes after it has the moment in it at which it was asked for.
        html: body.split('<script type="application/json"')[0] ?? "",
      }));
      const together = yield* Effect.all(Array.replicate(visit, 8), {
        concurrency: "unbounded",
      });
      const alone = yield* visit;
      assert.strictEqual(alone.status, page === "NotFound" ? 404 : 200);
      assert.include(alone.html, text);
      for (const seen of together) assert.deepStrictEqual(seen, alone);
      assert.deepStrictEqual(site.logged, []);
    }),
  );
}
