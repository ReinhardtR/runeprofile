import { Effect } from "effect";
import { assert, it, vi } from "vitest";

import * as Logs from "./logs.ts";
import { orUndefined } from "./or-undefined.ts";

it("says why something failed that we can do without", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const mistake = new TypeError("Cannot read properties of null");
  await Effect.die(mistake).pipe(
    orUndefined("Suggesting"),
    Effect.provide(Logs.make({}).forCron("* * * * *")),
    Effect.runPromise,
  );
  // Cloudflare keeps a line as JSON.
  const logged = JSON.stringify(error.mock.calls);
  assert.include(logged, "Suggesting failed");
  assert.include(logged, mistake.message);
});
