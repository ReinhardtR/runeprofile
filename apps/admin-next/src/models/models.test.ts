import { assert, it } from "@effect/vitest";
import { Effect } from "effect";

import { withWorker } from "../testing/worker.ts";

it.live("models come as they were uploaded", () =>
  withWorker(({ client, outside: { files } }) =>
    Effect.gen(function* () {
      files.set("example", "the model").set("example-pet", "the pet");
      const find = (username: string, kind: "pet" | "player") =>
        client.models.find({ payload: { username, kind } });
      const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
      assert.strictEqual(text(yield* find("Example", "player")), "the model");
      assert.strictEqual(text(yield* find("Example", "pet")), "the pet");
      assert.strictEqual(
        (yield* Effect.flip(find("Alice", "player"))).message,
        "Alice never uploaded a model.",
      );
      assert.strictEqual(
        (yield* Effect.flip(find("Alice", "pet"))).message,
        "Alice has no pet model.",
      );
    }),
  ),
);
