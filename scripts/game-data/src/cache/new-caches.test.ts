import { NodeServices } from "@effect/platform-node";
import { assert, describe, it } from "@effect/vitest";
import { ConfigProvider, Effect, FileSystem, Layer, Option } from "effect";
import { TestClock } from "effect/testing";

import { makeTestBucket } from "../testing/bucket.ts";
import { makeTestWeb } from "../testing/web.ts";
import { CacheMirror } from "./cache-mirror.ts";
import { checkDiskStore, checkMirror, recordMirror } from "./new-caches.ts";
import { OpenRs2 } from "./open-rs2.ts";

const cacheOf = (id: number, timestamp: string | null, more = {}) => ({
  id,
  scope: "runescape",
  game: "oldschool",
  environment: "live",
  language: "en",
  timestamp,
  disk_store_valid: true,
  ...more,
});
const caches = [
  cacheOf(1, "2026-12-01T00:00:00Z"),
  cacheOf(2, "2026-12-09T00:00:00Z"),
  cacheOf(3, "2026-12-20T00:00:00Z", { disk_store_valid: false }),
  cacheOf(4, "2026-12-21T00:00:00Z", { environment: "beta" }),
  cacheOf(5, null),
];
const commits = [{ sha: "abc", commit: { message: "Update\n\nmore" } }];

const layerOutputs = (file: string) =>
  ConfigProvider.layer(ConfigProvider.fromUnknown({ GITHUB_OUTPUT: file }));

/** Gives what the later steps of a GitHub workflow would see. */
const checkWithMarkers = Effect.fnUntraced(function* (
  answer: () => Response,
  markers: Readonly<Record<string, string>> = {},
  { isForced = false } = {},
) {
  const fs = yield* FileSystem.FileSystem;
  const file = yield* fs.makeTempFileScoped();
  const result = yield* checkDiskStore({
    isForced,
    downloadTo: Option.none(),
  }).pipe(
    Effect.provide(
      Layer.mergeAll(
        OpenRs2.layer.pipe(Layer.provide(makeTestWeb(answer).layer)),
        makeTestBucket(markers).layer,
        layerOutputs(file),
      ),
    ),
    Effect.result,
  );
  return { result, outputs: yield* fs.readFileString(file) };
});

describe("looking for a new cache", () => {
  const diskMarker = (text: string) => ({
    "meta/last-processed-cache.json": text,
  });
  const list = () => Response.json(caches);

  it.effect("finds the newest live one with a disk store", () =>
    Effect.gen(function* () {
      const { outputs } = yield* checkWithMarkers(list);
      assert.strictEqual(outputs, "new=true\ncache_id=2\ncache_dir=\n");
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );

  it.effect("skips one that was handled, unless forced", () =>
    Effect.gen(function* () {
      const marker = diskMarker(`{"id":2}`);
      assert.include(
        (yield* checkWithMarkers(list, marker)).outputs,
        "new=false",
      );
      assert.include(
        (yield* checkWithMarkers(list, marker, { isForced: true })).outputs,
        "new=true",
      );
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );

  const odd: Readonly<Record<string, () => Response>> = {
    "is down": () => new Response("", { status: 503 }),
    "gives a web page": () => new Response("<html>"),
    "has no caches": () => Response.json([]),
    "has caches we don't understand": () => Response.json([{ id: "one" }]),
  };
  for (const [what, answer] of Object.entries(odd)) {
    it.effect(
      `fails, without telling the workflow anything, when OpenRS2 ${what}`,
      () =>
        Effect.gen(function* () {
          const { result, outputs } = yield* checkWithMarkers(answer);
          assert.match(
            result._tag === "Failure" ? result.failure.message : "",
            /^OpenRS2: /,
          );
          assert.strictEqual(outputs, "");
        }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    );
  }

  it.effect("fails on a marker it doesn't understand", () =>
    Effect.gen(function* () {
      const { result } = yield* checkWithMarkers(list, diskMarker("nope"));
      assert.strictEqual(result._tag, "Failure");
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );
});

describe("CacheMirror", () => {
  const withMirror = (answer: () => Response) =>
    Effect.provide(
      CacheMirror.layer.pipe(Layer.provide(makeTestWeb(answer).layer)),
    );
  const readFile = Effect.flatMap(CacheMirror, (mirror) =>
    mirror.file("abc", "names"),
  );

  it.effect("tells a file it doesn't have from being down", () =>
    Effect.gen(function* () {
      const missing = yield* readFile.pipe(
        withMirror(() => new Response("", { status: 404 })),
      );
      assert.isTrue(Option.isNone(missing));
      const error = yield* readFile.pipe(
        withMirror(() => new Response("", { status: 500 })),
        Effect.flip,
      );
      assert.match(error.message, /^abextm\/osrs-cache: /);
    }),
  );

  it.effect("compares the last commit with the one we handled", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const file = yield* fs.makeTempFileScoped();
      const marker = "meta/last-processed-data-commit.json";
      for (const sha of ["abc", "older"]) {
        yield* checkMirror({ isForced: false }).pipe(
          withMirror(() => Response.json(commits)),
          Effect.provide(
            Layer.merge(
              makeTestBucket({ [marker]: JSON.stringify({ sha }) }).layer,
              layerOutputs(file),
            ),
          ),
        );
      }
      assert.strictEqual(
        yield* fs.readFileString(file),
        "new=false\ncommit_sha=abc\nnew=true\ncommit_sha=abc\n",
      );
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );

  it.effect("records a commit", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(Date.UTC(2026, 11, 30));
      const { layer, uploads } = makeTestBucket();
      yield* recordMirror("abc").pipe(Effect.provide(layer));
      assert.deepStrictEqual(uploads, [
        {
          key: "meta/last-processed-data-commit.json",
          body: `{"sha":"abc","processedAt":"2026-12-30T00:00:00.000Z"}`,
          type: "application/json",
        },
      ]);
    }),
  );
});
