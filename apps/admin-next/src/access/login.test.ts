import { assert, describe, it } from "@effect/vitest";
import { Effect, Record } from "effect";
import { afterEach, vi } from "vitest";

import { ApiRoutes } from "../server/api-routes.ts";
import { changesOf } from "../testing/changes.ts";
import { endpoints, otherPaths, pages } from "../testing/contract.ts";
import {
  AUDIENCE,
  EMAIL,
  TEAM,
  badTokens,
  claims,
  sign,
} from "../testing/tokens.ts";
import { SITE, withWorker } from "../testing/worker.ts";
import { TOKEN_HEADER } from "./check-access.ts";

const LOGS = ["log", "error", "warn", "info", "debug"] as const;
const METHODS = ["GET", "HEAD", "POST", "PUT", "DELETE", "OPTIONS"];

const request = (method: string, path: string, token: string | undefined) => {
  const headers = new Headers({
    origin: SITE,
    "content-type": "application/json",
  });
  if (token !== undefined) headers.set(TOKEN_HEADER, token);
  return new Request(`${SITE}${path}`, { method, headers, redirect: "manual" });
};

const everything = [
  ...endpoints,
  ...[...pages, ...otherPaths].flatMap((path) =>
    METHODS.map((method) => ({ method, path })),
  ),
];

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the login", () => {
  it.live(
    "is asked for by every endpoint, page, file and other path",
    () =>
      withWorker(({ keys, outside, send }) =>
        Effect.gen(function* () {
          assert.isAtLeast(endpoints.length, 35);
          const { changes } = yield* changesOf(
            Effect.gen(function* () {
              const wrong = Record.toEntries(yield* badTokens(keys));
              for (const [name, token] of wrong) {
                for (const { method, path } of everything) {
                  const response = yield* send(request(method, path, token));
                  const what = `${name}: ${method} ${path}`;
                  assert.strictEqual(response.status, 403, what);
                  const text = yield* Effect.promise(() => response.text());
                  assert.include(["Forbidden", ""], text, what);
                }
              }
            }),
          );
          assert.deepStrictEqual(changes, {});
          assert.deepStrictEqual(outside.asked, []);
          assert.deepStrictEqual(outside.requests, []);
        }),
      ),
    60_000,
  );

  it.live("lets the admin reach every endpoint and page", () =>
    withWorker(({ send, token }) =>
      Effect.gen(function* () {
        vi.spyOn(console, "log").mockImplementation(() => {});
        for (const { method, name, path } of endpoints) {
          const { status } = yield* send(request(method, path, token));
          const isIncomplete = method === "POST" || path.endsWith("/:file");
          assert.strictEqual(status, isIncomplete ? 400 : 200, name);
        }
        for (const path of pages) {
          const { status } = yield* send(request("GET", path, token));
          const isPage = path !== "/nothing-here";
          assert.strictEqual(status, isPage ? 200 : 404, path);
        }
      }),
    ),
  );

  it.live(
    "is checked again by every endpoint, without the gate",
    () =>
      withWorker(
        ({ keys, send, token }) =>
          Effect.gen(function* () {
            const wrong = Record.toEntries(yield* badTokens(keys));
            for (const { method, name, path } of endpoints) {
              for (const [reason, bad] of wrong) {
                const { status } = yield* send(request(method, path, bad));
                assert.strictEqual(status, 403, `${reason}: ${name}`);
              }
              const { status } = yield* send(request(method, path, token));
              assert.notStrictEqual(status, 403, name);
            }
          }),
        { routes: ApiRoutes },
      ),
    60_000,
  );

  it.live("takes the email in any case, and one of several audiences", () =>
    withWorker(({ keys, send }) =>
      Effect.gen(function* () {
        const token = yield* sign(
          keys,
          yield* claims({
            email: EMAIL.toUpperCase(),
            aud: ["another", AUDIENCE],
          }),
        );
        const { status } = yield* send(request("GET", "/", token));
        assert.strictEqual(status, 200);
      }),
    ),
  );

  it.live("takes no other letter that looks like one of the email", () =>
    withWorker(
      ({ keys, send }) =>
        Effect.gen(function* () {
          const statusOf = Effect.fnUntraced(function* (email: string) {
            const token = yield* sign(keys, yield* claims({ email }));
            return (yield* send(request("GET", "/", token))).status;
          });
          assert.strictEqual(yield* statusOf("Kim@example.com"), 200);
          assert.strictEqual(yield* statusOf("\u212Aim@example.com"), 403);
        }),
      { env: { ADMIN_EMAIL: "kim@example.com" } },
    ),
  );

  it.live("is never logged", () =>
    withWorker(({ keys, send, token }) =>
      Effect.gen(function* () {
        const logged = new Array<unknown>();
        for (const name of LOGS) {
          vi.spyOn(console, name).mockImplementation((...parts) => {
            logged.push(...parts);
          });
        }
        const wrong = Record.values(yield* badTokens(keys));
        for (const sent of [token, ...wrong]) {
          yield* send(request("GET", "/api/bans", sent));
          yield* send(request("POST", "/api/bans/unban", sent));
        }
        const text = JSON.stringify(logged);
        for (const part of token.split(".")) assert.notInclude(text, part);
      }),
    ),
  );

  const brokenSettings = {
    "no team": { ACCESS_TEAM_DOMAIN: undefined },
    "an empty team": { ACCESS_TEAM_DOMAIN: "" },
    "a placeholder team": { ACCESS_TEAM_DOMAIN: "REPLACE" },
    "a placeholder team name": {
      ACCESS_TEAM_DOMAIN: "REPLACE.cloudflareaccess.com",
    },
    "another domain": { ACCESS_TEAM_DOMAIN: "evil.example.com" },
    "a team with a path": {
      ACCESS_TEAM_DOMAIN: "evil.example.com/x.cloudflareaccess.com",
    },
    "no audience": { ACCESS_APP_AUD: undefined },
    "a placeholder audience": { ACCESS_APP_AUD: "REPLACE_ME" },
    "no email": { ADMIN_EMAIL: undefined },
    "an empty email": { ADMIN_EMAIL: "" },
    "a placeholder email": { ADMIN_EMAIL: "REPLACE@example.com" },
  };
  for (const [name, env] of Object.entries(brokenSettings)) {
    it.live(`lets nobody in with ${name}, not even with a token for it`, () =>
      withWorker(
        ({ keys, send, token }) =>
          Effect.gen(function* () {
            const team =
              "ACCESS_TEAM_DOMAIN" in env ? env.ACCESS_TEAM_DOMAIN : TEAM;
            const matching = yield* sign(
              keys,
              yield* claims({
                iss: `https://${team}`,
                aud: [
                  "ACCESS_APP_AUD" in env ? `${env.ACCESS_APP_AUD}` : AUDIENCE,
                ],
                email: "ADMIN_EMAIL" in env ? `${env.ADMIN_EMAIL}` : EMAIL,
              }),
            );
            for (const path of ["/", "/api/bans", "/assets/index.js"]) {
              for (const sent of [token, matching]) {
                const { status } = yield* send(request("GET", path, sent));
                assert.strictEqual(status, 403, path);
              }
            }
          }),
        { env },
      ),
    );
  }
});
