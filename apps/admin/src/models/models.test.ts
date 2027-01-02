import { assert, it } from "@effect/vitest";
import { Effect } from "effect";

import { TOKEN_HEADER } from "../access/check-access.ts";
import { SITE, withWorker } from "../testing/worker.ts";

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

it.live("a face comes from the API, as a picture that stays private", () =>
  withWorker(({ outside, send, token }) =>
    Effect.gen(function* () {
      const response = yield* send(
        new Request(`${SITE}/api/models/Ex%20Old/face`, {
          headers: { [TOKEN_HEADER]: token },
        }),
      );
      assert.strictEqual(response.status, 200);
      assert.strictEqual(response.headers.get("content-type"), "image/png");
      assert.strictEqual(
        response.headers.get("cache-control"),
        "private, max-age=600",
      );
      assert.deepStrictEqual(outside.asked, ["drawFace"]);
    }),
  ),
);
