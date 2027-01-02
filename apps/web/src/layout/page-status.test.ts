import { assert, it } from "@effect/vitest";

import { statusOf } from "./page-status.ts";

it("the status of a page is never what a player typed", () => {
  assert.strictEqual(statusOf('<main><div data-status="404">'), 404);
  assert.strictEqual(statusOf('<b class="a" data-status="500">x</b>'), 500);
  assert.strictEqual(statusOf("<main>Example</main>"), 200);
  assert.strictEqual(statusOf('<b>The Pax data-status="404"</b>'), 200);
});
