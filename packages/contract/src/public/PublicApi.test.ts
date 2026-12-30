import { NodeFileSystem } from "@effect/platform-node";
import { assert, describe, it } from "@effect/vitest";
import { Effect, FileSystem } from "effect";
import { OpenApi } from "effect/http-api";
import { fileURLToPath } from "node:url";

import { PublicApi } from "./PublicApi.ts";
import { linesOf } from "./testing/linesOf.ts";

const pathOf = (line: string) => line.split(" ")[1];

describe("PublicApi", () => {
  it.effect("still has everything that was in the docs before Effect", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const released = yield* fs.readFileString(
        fileURLToPath(new URL("./testing/released.txt", import.meta.url)),
      );
      const now = linesOf(OpenApi.fromApi(PublicApi));
      const paths = new Set(Array.from(now, pathOf));
      const gone = released
        .trim()
        .split("\n")
        .filter((line) => paths.has(pathOf(line)) && !now.has(line));
      assert.deepStrictEqual(gone, []);
    }).pipe(Effect.provide(NodeFileSystem.layer)),
  );
});
