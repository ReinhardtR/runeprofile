import { assert, it } from "@effect/vitest";
import { Array, Effect } from "effect";

import { PAGES } from "../src/testing/pages.ts";
import { freshSite } from "./site.ts";

for (const [page, [path, text]] of Object.entries(PAGES)) {
  it.live(`${page} for visitors who come together`, () =>
    Effect.gen(function* () {
      const site = yield* freshSite();
      const visit = Effect.gen(function* () {
        const response = yield* site.get(path);
        const html = yield* Effect.promise(() => response.text());
        // What comes after it has the moment in it at which it was asked for.
        const [body = ""] = html.split('<script type="application/json"');
        return { status: response.status, body };
      });
      const together = yield* Effect.all(Array.replicate(visit, 8), {
        concurrency: "unbounded",
      });
      const alone = yield* visit;
      assert.strictEqual(alone.status, page === "NotFound" ? 404 : 200);
      assert.include(alone.body, text);
      for (const seen of together) assert.deepStrictEqual(seen, alone);
      assert.deepStrictEqual(site.logged, []);
    }),
  );
}
