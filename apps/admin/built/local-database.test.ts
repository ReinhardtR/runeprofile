import { assert, it } from "@effect/vitest";
import { Effect } from "effect";
import { FetchHttpClient, HttpBody, HttpClient } from "effect/http";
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
    const { origin } = new URL(url);
    const bans = yield* HttpClient.get(`${origin}/api/bans`);
    assert.deepStrictEqual([bans.status, yield* bans.json], [200, []]);
    // The API that runs next to it.
    const checked = yield* HttpClient.post(`${origin}/api/names/check`, {
      headers: { origin },
      body: HttpBody.jsonUnsafe({ accountId: accountIdOf("nobody") }),
    });
    assert.deepStrictEqual(
      [checked.status, yield* checked.json],
      [409, { _tag: "NotDone", message: "Account not found." }],
    );
  }).pipe(Effect.scoped, Effect.provide(FetchHttpClient.layer)),
);
