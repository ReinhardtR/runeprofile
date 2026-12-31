import { assert, it } from "@effect/vitest";
import { Effect } from "effect";
import { join } from "node:path";
import { createServer } from "vite";
import { vi } from "vitest";

import { Postgres } from "@runeprofile/database/testing";

import { accountIdOf } from "../src/testing/rows.ts";

const PRODUCTION = "postgresql://nobody:nobody@127.0.0.1:1/production";

it.live("local development never uses another database", () =>
  Effect.gen(function* () {
    yield* Effect.addFinalizer(() => Effect.sync(() => vi.unstubAllEnvs()));
    vi.stubEnv("LOCAL_DATABASE", yield* Postgres.url);
    for (const tool of ["CLOUDFLARE", "WRANGLER"]) {
      vi.stubEnv(
        `${tool}_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE`,
        PRODUCTION,
      );
    }
    const vite = yield* Effect.acquireRelease(
      Effect.promise(() =>
        createServer({
          root: join(import.meta.dirname, ".."),
          logLevel: "silent",
          server: { port: 0 },
        }),
      ),
      (vite) => Effect.promise(() => vite.close()),
    );
    yield* Effect.promise(() => vite.listen());
    const [url = ""] = vite.resolvedUrls?.local ?? [];
    const ask = (path: string, init?: RequestInit) =>
      Effect.promise(async () => {
        const response = await fetch(new URL(path, url), init);
        return [response.status, await response.json()];
      });
    assert.deepStrictEqual(yield* ask("/api/bans"), [200, []]);
    // The API that runs next to it.
    const [status, answer] = yield* ask("/api/names/check", {
      method: "POST",
      headers: {
        origin: new URL(url).origin,
        "content-type": "application/json",
      },
      body: JSON.stringify({ accountId: accountIdOf("nobody") }),
    });
    assert.strictEqual(status, 409);
    assert.strictEqual(answer.message, "Account not found.");
  }).pipe(Effect.scoped),
);
