import { NodeServices } from "@effect/platform-node";
import { assert, it } from "@effect/vitest";
import { Duration, Effect, Fiber, FileSystem, Schema } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { TestClock } from "effect/testing";

import { keepOldFiles } from "./old-files.ts";

const DAY = Duration.toMillis("1 day");
const NOW = 100 * DAY;

type Answer = () => Effect.Effect<Response>;
const answer =
  (body: string, init?: ResponseInit): Answer =>
  () =>
    Effect.sync(() => new Response(body, init));

/** Builds a site with `new.js`, while the live one has these files. */
const build = Effect.fnUntraced(function* (
  live: Readonly<Record<string, Answer>>,
) {
  const fs = yield* FileSystem.FileSystem;
  const client = yield* fs.makeTempDirectoryScoped();
  yield* fs.makeDirectory(`${client}/assets`);
  yield* fs.writeFileString(`${client}/assets/new.js`, "new");
  const asked: string[] = [];
  const http = HttpClient.make((request, { pathname }) => {
    asked.push(pathname);
    const found = live[pathname] ?? answer("Not found", { status: 404 });
    return Effect.map(found(), (response) =>
      HttpClientResponse.fromWeb(request, response),
    );
  });

  yield* TestClock.setTime(NOW);
  const building = yield* keepOldFiles({
    client,
    liveSite: "https://live.test",
  }).pipe(Effect.provideService(HttpClient.HttpClient, http), Effect.forkChild);
  // The files are real, and those don't wait for this clock.
  yield* Effect.sleep("1 millis").pipe(
    TestClock.withLive,
    Effect.andThen(TestClock.adjust("1 second")),
    Effect.repeat({ until: () => building.pollUnsafe() !== undefined }),
  );
  yield* Fiber.join(building);

  const manifest = yield* fs.readFileString(`${client}/asset-history.json`);
  return {
    asked,
    files: yield* fs.readDirectory(`${client}/assets`),
    manifest: yield* Schema.decodeEffect(Schema.fromJsonString(Schema.Unknown))(
      manifest,
    ),
  };
});

const manifest = (
  current: readonly string[],
  old: Readonly<Record<string, number>> = {},
) => ({ "/asset-history.json": answer(JSON.stringify({ current, old })) });

it.layer(NodeServices.layer)("a deploy", (it) => {
  it.effect("keeps the files it replaces, counted from now", () =>
    Effect.gen(function* () {
      const { files, manifest: written } = yield* build({
        ...manifest(["before.js", "new.js"], { "older.js": NOW - 13 * DAY }),
        "/assets/before.js": answer("before"),
        "/assets/older.js": answer("older"),
      });
      assert.sameMembers(files, ["before.js", "new.js", "older.js"]);
      assert.deepStrictEqual(written, {
        current: ["new.js"],
        old: { "before.js": NOW, "older.js": NOW - 13 * DAY },
      });
    }),
  );

  it.effect("lets go of them after 14 days", () =>
    Effect.gen(function* () {
      const { asked, files } = yield* build({
        ...manifest([], { "older.js": NOW - 14 * DAY }),
        "/assets/older.js": answer("older"),
      });
      assert.deepStrictEqual(files, ["new.js"]);
      assert.deepStrictEqual(asked, ["/asset-history.json"]);
    }),
  );

  it.effect("goes on without what isn't there, or isn't a file", () =>
    Effect.gen(function* () {
      const { asked, files } = yield* build({
        ...manifest(["gone.js", "page.js", "../../up.js", "before.js"]),
        "/assets/page.js": answer("<html>", {
          headers: { "content-type": "text/html; charset=utf-8" },
        }),
        "/assets/before.js": answer("before"),
      });
      assert.sameMembers(files, ["before.js", "new.js"]);
      assert.isFalse(asked.some((path) => path.includes("up.js")));
    }),
  );

  it.effect("tries again when the live site has a hiccup", () =>
    Effect.gen(function* () {
      let times = 0;
      const { files } = yield* build({
        ...manifest(["before.js"]),
        "/assets/before.js": () => {
          times += 1;
          return times < 3 ? answer("", { status: 503 })() : answer("before")();
        },
      });
      assert.sameMembers(files, ["before.js", "new.js"]);
    }),
  );

  it.effect("isn't held up by a live site that hangs", () =>
    Effect.gen(function* () {
      const slow = Array.from({ length: 200 }, (_, nr) => `slow-${nr}.js`);
      const { manifest: written } = yield* build({
        ...manifest(["before.js", ...slow]),
        "/assets/before.js": answer("before"),
        ...Object.fromEntries(
          slow.map((name) => [`/assets/${name}`, () => Effect.never]),
        ),
      });
      assert.deepStrictEqual(written, {
        current: ["new.js"],
        old: { "before.js": NOW },
      });
    }),
  );

  it.effect("still tells the next one what is in it when that is down", () =>
    Effect.gen(function* () {
      const { manifest: written } = yield* build({
        "/asset-history.json": answer("", { status: 500 }),
      });
      assert.deepStrictEqual(written, { current: ["new.js"], old: {} });
    }),
  );
});
