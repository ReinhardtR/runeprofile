import { assert, layer } from "@effect/vitest";
import { Context, Effect, Layer, Redacted } from "effect";
import { createHash } from "node:crypto";
import { beforeEach, vi } from "vitest";

import { Database } from "@runeprofile/database";
import { Postgres, insert } from "@runeprofile/database/testing";

import { ID, seed, token } from "../recordings/testing/seed.ts";
import { type Init, startApi } from "../recordings/testing/whole-api.ts";
import { startOver } from "../recordings/testing/world.ts";
import { hideAccountIds } from "./hide-account-ids.ts";

/** Like the plugin makes them, with what has to be encoded in a path. */
const REAL = "Example/of+an/id0123456789a=";

const hashOf = (id: string) =>
  createHash("sha256").update(id).digest("hex").slice(0, 12);

/** Sends a request, and says what was logged. */
class Logged extends Context.Service<
  Logged,
  (path: string, init?: Init) => Effect.Effect<string>
>()("runeprofile/testing/Logged") {
  static readonly layer = Layer.unwrap(
    Effect.map(Postgres.url, (url) =>
      Layer.effect(
        Logged,
        Effect.gen(function* () {
          const send = startApi(url);
          yield* seed;
          yield* insert("accounts", {
            id: REAL,
            username: "Real",
            accountType: 0,
          });
          return Logged.of((path, init = {}) =>
            Effect.promise(async () => {
              // All of them, also the fast ones that went well.
              vi.spyOn(Math, "random").mockReturnValue(0);
              const lines = [
                vi.spyOn(console, "log"),
                vi.spyOn(console, "error"),
                vi.spyOn(console, "warn"),
                vi.spyOn(console, "info"),
              ];
              for (const line of lines) {
                line.mockReset().mockImplementation(() => {});
              }
              await send(path, init);
              return JSON.stringify(lines.map(({ mock }) => mock.calls));
            }),
          );
        }),
      ).pipe(Layer.provide(Database.layer(Redacted.make(url)))),
    ),
  );
}

const json = (body: object): Init => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});
const form = (fields: Record<string, string | File>, headers = {}): Init => {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.set(name, value);
  return { method: "POST", body, headers };
};
const session = { cookie: `__Host-session=${token(ID.alice)}` };

beforeEach(startOver);

layer(Logged.layer, { excludeTestServices: true })("the log", (it) => {
  const id = encodeURIComponent(REAL);
  const drop = { type: "valuable_drop", data: { itemId: 4151, value: 1 } };
  const requests: ReadonlyArray<readonly [string, string, Init?]> = [
    [REAL, "/profiles/boss-records", json({ id: REAL })],
    [REAL, "/profiles/activities", json({ id: REAL, activities: [drop] })],
    [
      REAL,
      "/profiles/set-default-clog-page",
      json({ id: REAL, page: "Zulrah" }),
    ],
    [
      REAL,
      "/profiles/models",
      form({ accountId: REAL, model: new File(["a"], "a.glb") }),
    ],
    [REAL, `/profiles/accounts/${id}`],
    [REAL, `/profiles/accounts/${id}/activities`],
    [
      REAL,
      `/profiles/accounts/${id}/activities/10000000-0000-4000-8000-000000000001`,
      { method: "DELETE" },
    ],
    [REAL, "/customize/link", json({ id: REAL, page: "profile" })],
    [ID.alice, "/customize/clan", { headers: session }],
    [
      ID.alice,
      "/customize/clan",
      form({ username: "Alice", links: "{}" }, session),
    ],
    [REAL, `/profiles/${id}`, { method: "DELETE" }],
  ];

  for (const [account, path, init] of requests) {
    const name = path.replace(id, ":id");
    it.effect(`says who it is without the id: ${name}`, () =>
      Effect.gen(function* () {
        const logged = yield* (yield* Logged)(path, init);
        assert.include(logged, `"account":"${hashOf(account)}"`);
        for (const secret of [account, encodeURIComponent(account)]) {
          assert.notInclude(logged, secret);
        }
      }),
    );
  }

  it.effect("has no id from a path that isn't ours", () =>
    Effect.gen(function* () {
      const send = yield* Logged;
      for (const path of [
        `/profiles/${id}/`,
        `/profiles/${REAL}/more`,
        `/${id}`,
        `/profiles/${id}`,
        `/clans/${id}`,
        `/customize/${token(ID.alice)}`,
        `/v1/accounts/${id}`,
      ]) {
        for (const method of ["GET", "OPTIONS", "PUT"]) {
          const logged = yield* send(path, { method });
          assert.include(logged, "http_request");
          for (const secret of [REAL, id, "id0123456789a", token(ID.alice)]) {
            assert.notInclude(logged, secret, `${method} ${path}`);
          }
        }
      }
      assert.include(yield* send("/clans/a/nope"), '"path":"/clans/a/nope"');
    }),
  );

  it.effect("has none from an error or a list", () =>
    Effect.sync(() => {
      assert.deepStrictEqual(
        hideAccountIds({
          message: [`Key (id)=(${REAL}) exists`, 5, null],
          cause: { path: `/a/${id}` },
        }),
        {
          message: ["Key (id)=((account id)) exists", 5, null],
          cause: { path: "/a/(account id)" },
        },
      );
    }),
  );
});
