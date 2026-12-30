import { NodeServices } from "@effect/platform-node";
import { assert, describe, it } from "@effect/vitest";
import { Effect, FileSystem, Path } from "effect";
import { OpenApi } from "effect/http-api";

import { PublicApi } from "./public-api.ts";
import { linesOf } from "./testing/lines-of.ts";

const pathOf = (line: string) => line.split(" ")[1];

describe("PublicApi", () => {
  it.effect("still has everything that was in the docs before Effect", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const released = yield* fs.readFileString(
        path.join(import.meta.dirname, "testing/released.txt"),
      );
      const now = linesOf(OpenApi.fromApi(PublicApi));
      const paths = new Set(Array.from(now, pathOf));
      const gone = released
        .trim()
        .split("\n")
        .filter((line) => paths.has(pathOf(line)) && !now.has(line));
      assert.deepStrictEqual(gone, []);
    }).pipe(Effect.provide(NodeServices.layer)),
  );
});
