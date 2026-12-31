import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

import { changesOf } from "../testing/changes.ts";
import { endpoints } from "../testing/contract.ts";
import { SITE, withWorker } from "../testing/worker.ts";
import { TOKEN_HEADER } from "./check-access.ts";

const writes = endpoints.filter(({ method }) => method !== "GET");

const pathOf = ({ path }: { readonly path: string }) => path;

const attempts: Record<string, Record<string, string>> = {
  "from another site": {
    origin: "https://evil.example.com",
    "content-type": "application/json",
  },
  "from a site next to this one": {
    origin: "https://www.example.com",
    "content-type": "application/json",
  },
  "from this name without https": {
    origin: "http://admin.example.com",
    "content-type": "application/json",
  },
  "from a sandboxed frame": {
    origin: "null",
    "content-type": "application/json",
  },
  "without an origin": { "content-type": "application/json" },
  "as a form": {
    origin: SITE,
    "content-type": "application/x-www-form-urlencoded",
  },
  "as text": { origin: SITE, "content-type": "text/plain" },
  "as text that mentions JSON": {
    origin: SITE,
    "content-type": "text/plain; application/json",
  },
  "without a type": { origin: SITE },
};

describe("another site, in the admin's browser", () => {
  for (const [name, headers] of Object.entries(attempts)) {
    it.live(`can't ask for anything ${name}`, () =>
      withWorker(({ outside, send, token }) =>
        Effect.gen(function* () {
          for (const { method, path } of writes) {
            const response = yield* send(
              new Request(`${SITE}${path}`, {
                method,
                headers: { ...headers, [TOKEN_HEADER]: token },
              }),
            );
            assert.strictEqual(response.status, 403, `${method} ${path}`);
          }
          assert.deepStrictEqual(outside.asked, []);
        }),
      ),
    );
  }

  it.live("may not read what the admin can", () =>
    withWorker(({ send, token }) =>
      Effect.gen(function* () {
        const { headers } = yield* send(
          new Request(`${SITE}/api/bans`, {
            headers: {
              [TOKEN_HEADER]: token,
              origin: "https://evil.example.com",
            },
          }),
        );
        assert.isFalse(headers.has("access-control-allow-origin"));
        assert.strictEqual(
          headers.get("cross-origin-resource-policy"),
          "same-origin",
        );
      }),
    ),
  );

  it.live("can't load anything into its own page", () =>
    withWorker(({ outside, send, token }) =>
      Effect.gen(function* () {
        const reads = endpoints.filter(({ method }) => method === "GET");
        for (const site of ["cross-site", "same-site"]) {
          for (const path of ["/", "/assets/index.js", ...reads.map(pathOf)]) {
            const { status } = yield* send(
              new Request(`${SITE}${path}`, {
                headers: {
                  [TOKEN_HEADER]: token,
                  "sec-fetch-site": site,
                  "sec-fetch-mode": "no-cors",
                },
              }),
            );
            assert.strictEqual(status, 403, `${site} ${path}`);
          }
        }
        assert.deepStrictEqual(outside.asked, []);
      }),
    ),
  );

  it.live("changes nothing with a link", () =>
    withWorker(({ outside, send, token }) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        // Any write would fail, not only one that leaves a trace.
        yield* sql`
          do $$ begin
            execute format(
              'alter database %I set default_transaction_read_only = on',
              current_database()
            );
          end $$
        `.unprepared;
        const reads = endpoints.filter(({ method }) => method === "GET");
        assert.isAtLeast(reads.length, 6);
        const { changes } = yield* changesOf(
          Effect.forEach(reads, ({ path }) =>
            Effect.gen(function* () {
              const { status } = yield* send(
                new Request(`${SITE}${path}`, {
                  headers: {
                    [TOKEN_HEADER]: token,
                    "sec-fetch-site": "cross-site",
                    "sec-fetch-mode": "navigate",
                  },
                }),
              );
              const isIncomplete = path.endsWith("/:file");
              assert.strictEqual(status, isIncomplete ? 400 : 200, path);
            }),
          ),
        );
        assert.deepStrictEqual(changes, {});
        // It draws a picture, as it does for everyone on the website.
        assert.deepStrictEqual(outside.asked, ["drawFace"]);
        assert.deepStrictEqual(outside.requests, []);
      }),
    ),
  );
});

it.live("every answer has headers that keep it private", () =>
  withWorker(({ send, token }) =>
    Effect.gen(function* () {
      for (const [path, login] of [
        ["/", token],
        ["/api/bans", token],
        ["/nothing-here", token],
        ["/", ""],
      ] as const) {
        const { headers } = yield* send(
          new Request(`${SITE}${path}`, { headers: { [TOKEN_HEADER]: login } }),
        );
        assert.strictEqual(headers.get("cache-control"), "no-store");
        assert.strictEqual(headers.get("x-frame-options"), "DENY");
        assert.strictEqual(headers.get("x-content-type-options"), "nosniff");
        assert.include(headers.get("x-robots-tag"), "noindex");
        const policy = headers.get("content-security-policy");
        assert.include(policy, "script-src 'self';");
        assert.include(policy, "frame-ancestors 'none'");
      }
    }),
  ),
);
