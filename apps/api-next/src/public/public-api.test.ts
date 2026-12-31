import { NodeServices } from "@effect/platform-node";
import { assert, describe, it } from "@effect/vitest";
import { Effect, FileSystem, Path } from "effect";
import { OpenApi } from "effect/http-api";

import { PublicApi } from "./public-api.ts";
import { linesOf } from "./testing/lines-of.ts";

describe("PublicApi", () => {
  it.effect("still has everything that was in the docs before Effect", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const released = yield* fs.readFileString(
        path.join(import.meta.dirname, "testing/released.txt"),
      );
      const now = linesOf(OpenApi.fromApi(PublicApi));
      const gone = released
        .trim()
        .split("\n")
        .filter((line) => !now.has(line));
      assert.deepStrictEqual(gone, []);
    }).pipe(Effect.provide(NodeServices.layer)),
  );

  it("says that a key is optional, everywhere", () => {
    const { paths, security } = OpenApi.fromApi(PublicApi);
    assert.deepStrictEqual(security, [{}, { apiKey: [] }]);
    // That goes for each route that doesn't say something else.
    const routes = Object.values(paths).flatMap((path) => Object.values(path));
    assert.isNotEmpty(routes);
    for (const route of routes) assert.notProperty(route, "security");
  });
});
