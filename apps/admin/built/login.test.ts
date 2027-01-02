import { assert, describe, it } from "@effect/vitest";
import { Effect, Record, Struct } from "effect";
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createBuilder } from "vite";

import { Postgres } from "@runeprofile/database/testing";

import { endpoints, otherPaths, pages } from "../src/testing/contract.ts";
import { badTokens, claims, newKeys, sign } from "../src/testing/tokens.ts";
import { DIST, builtAdmin, deployed } from "./admin.ts";

const ROOT = join(DIST, "..");

const files = globSync("**/*.*", { cwd: join(DIST, "client") }).map(
  (file) => `/${file}`,
);

const everything = [
  ...endpoints,
  ...[...pages, ...files, ...otherPaths].flatMap((path) =>
    ["GET", "HEAD", "POST"].map((method) => ({ method, path })),
  ),
];

const HOSTS = [
  "https://admin.runeprofile.com",
  "http://localhost",
  "http://127.0.0.1",
];

describe("the built admin", () => {
  it.live("gives nothing without the login of the admin", () =>
    Effect.gen(function* () {
      const keys = yield* newKeys("one");
      const { send } = yield* builtAdmin({ keys });
      assert.isAtLeast(files.length, 10);
      for (const [name, token] of Record.toEntries(yield* badTokens(keys))) {
        yield* Effect.forEach(
          everything,
          Effect.fnUntraced(function* ({ method, path }) {
            const { status, text } = yield* send(path, token, { method });
            const what = `${name}: ${method} ${path}`;
            assert.strictEqual(status, 403, what);
            assert.include(["Forbidden", ""], text, what);
          }),
          { concurrency: 8 },
        );
      }
    }).pipe(Effect.scoped),
  );

  it.live("makes no exception for this computer", () =>
    Effect.gen(function* () {
      const keys = yield* newKeys("one");
      const { send } = yield* builtAdmin({ keys });
      for (const origin of HOSTS) {
        for (const headers of [
          {},
          { "cf-access-authenticated-user-email": deployed.ADMIN_EMAIL },
          { cookie: "CF_Authorization=nonsense" },
          { "x-forwarded-for": "127.0.0.1", "cf-connecting-ip": "127.0.0.1" },
        ]) {
          for (const path of ["/", "/api/bans", "/local/players"]) {
            const { status } = yield* send(path, undefined, {
              headers,
              origin,
            });
            assert.strictEqual(status, 403, `${origin}${path}`);
          }
        }
      }
    }).pipe(Effect.scoped),
  );

  it.live("lets the admin in, with the settings it is deployed with", () =>
    Effect.gen(function* () {
      const keys = yield* newKeys("one");
      const { asked, send } = yield* builtAdmin({
        keys,
        settings: deployed,
        databaseUrl: yield* Postgres.url,
      });
      const token = yield* sign(
        keys,
        yield* claims({
          email: deployed.ADMIN_EMAIL,
          iss: `https://${deployed.ACCESS_TEAM_DOMAIN}`,
          aud: [deployed.ACCESS_APP_AUD],
        }),
      );
      for (const path of [...pages, ...files]) {
        const { headers, status } = yield* send(path, token);
        const isPage = path !== "/nothing-here";
        assert.strictEqual(status, isPage ? 200 : 404, path);
        assert.include(
          headers.get("content-security-policy"),
          "default-src 'none'",
        );
      }
      const { status, text } = yield* send("/api/bans", token);
      assert.deepStrictEqual([status, text], [200, "[]"]);
      assert.deepStrictEqual(asked, [
        `https://${deployed.ACCESS_TEAM_DOMAIN}/cdn-cgi/access/certs`,
      ]);
    }).pipe(Effect.scoped),
  );

  it.live("knows a refusal of the API from an answer that got lost", () =>
    Effect.gen(function* () {
      const keys = yield* newKeys("one");
      const token = yield* sign(keys, yield* claims());
      const { send } = yield* builtAdmin({ keys });
      const ban = Effect.fnUntraced(function* (note: string | null) {
        const { status, text } = yield* send("/api/bans/ban", token, {
          method: "POST",
          body: {
            accountId: "0123456789abcdef",
            reason: "abuse",
            note,
            deletesProfile: false,
          },
        });
        return [status, JSON.parse(text)];
      });
      assert.deepStrictEqual(yield* ban(null), [
        409,
        { _tag: "NotDone", message: "Account not found." },
      ]);
      const [status, lost] = yield* ban("Never answers");
      assert.strictEqual(status, 500);
      assert.strictEqual(lost._tag, "MaybeDone");
    }).pipe(Effect.scoped),
  );

  it.live("refuses the admin too when it can't check who it is", () =>
    Effect.gen(function* () {
      const keys = yield* newKeys("one");
      const token = yield* sign(keys, yield* claims());
      const withoutKeys = yield* builtAdmin({ keys: undefined });
      assert.strictEqual((yield* withoutKeys.send("/", token)).status, 403);
      for (const name of Struct.keys(deployed)) {
        const settings = Record.remove(deployed, name);
        const { send } = yield* builtAdmin({ keys, settings });
        assert.strictEqual((yield* send("/", token)).status, 403, name);
      }
    }).pipe(Effect.scoped),
  );
});

describe("the way in for local development", () => {
  it("is in nothing that was built", () => {
    const built = globSync("**/*.{js,json}", { cwd: DIST });
    assert.isAtLeast(built.length, 20);
    for (const file of built) {
      const text = readFileSync(join(DIST, file), "utf8");
      assert.notMatch(text, /LOCAL_API|LOCAL_DATABASE|\/local\//, file);
    }
  });
});

describe("what doesn't belong somewhere", () => {
  for (const [file, mistake, reason] of [
    ["main.ts", "./local/main.ts", "lets everyone in, so it can't be in"],
    ["client.ts", "./server/files.ts", "is for the server only"],
    ["client.ts", "./platform/env.ts", "is for the server only"],
    ["client.ts", "@runeprofile/database", "is for the server only"],
    ["client.ts", "./bans/bans-sql.ts", "is for the server only"],
  ] as const) {
    it(`can't be built along by mistake: ${mistake} in ${file}`, async () => {
      const builder = await createBuilder({
        root: ROOT,
        logLevel: "silent",
        build: { write: false },
        plugins: [
          {
            name: "mistake",
            transform: (code, id) =>
              id === join(ROOT, "src", file)
                ? `${code}\nimport "${mistake}";`
                : undefined,
          },
        ],
      });
      await builder.buildApp().then(
        () => assert.fail("It was built"),
        (error: unknown) => assert.include(String(error), reason),
      );
    });
  }
});
