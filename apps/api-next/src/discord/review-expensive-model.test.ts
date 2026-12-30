import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer } from "effect";

import { Bucket } from "../platform/bucket.ts";
import { Cards } from "./cards.ts";

/** Every part of it has the next one in it twice. */
const nestedModel = (levels: number) => {
  const nodes = Array.from({ length: levels }, (_, i) => ({
    children: [i + 1, i + 1],
  }));
  const json = JSON.stringify({
    scenes: [{ nodes: [0] }],
    nodes: [...nodes, {}],
  });
  const text = Buffer.from(json.padEnd(Math.ceil(json.length / 4) * 4));
  const head = Buffer.alloc(20);
  [0x46546c67, 2, 20 + text.length, text.length, 0x4e4f534a].forEach((n, i) =>
    head.writeUInt32LE(n, i * 4),
  );
  return new Uint8Array(Buffer.concat([head, text]));
};

const largeInName = new TextEncoder().encode(
  [
    "ply",
    "format binary_little_endian 1.0",
    "element vertex 40000000",
    "element face 1",
    "end_header\n",
  ].join("\n"),
);

const draw = (model: Uint8Array<ArrayBuffer>) =>
  Effect.gen(function* () {
    const cards = yield* Cards;
    yield* Effect.exit(cards.portraitOf("Example"));
  }).pipe(
    Effect.provide(
      Cards.layer.pipe(
        Layer.provide(
          Bucket.layer({
            get: async () => ({ arrayBuffer: async () => model.buffer }),
          } as unknown as R2Bucket),
        ),
      ),
    ),
  );

describe("a small model that someone made up", () => {
  it.effect("doesn't keep the Worker busy for seconds", () =>
    Effect.gen(function* () {
      const model = nestedModel(22);
      assert.isBelow(model.length, 1000);
      const start = performance.now();
      yield* draw(model);
      assert.isBelow(performance.now() - start, 500);
    }),
  );

  it.effect("doesn't take more memory than a Worker has", () =>
    Effect.gen(function* () {
      const before = process.memoryUsage().arrayBuffers;
      yield* draw(largeInName);
      const megabytes = (process.memoryUsage().arrayBuffers - before) / 1e6;
      assert.isBelow(megabytes, 128);
    }),
  );
});
