import { assert, describe, it } from "@effect/vitest";
import { Effect, Exit, Layer } from "effect";
import { vi } from "vitest";

import { accountTypeOf } from "@runeprofile/domain/account";

import { Bucket } from "../platform/bucket.ts";
import { Cards } from "./cards.ts";
import { DEFAULT_MODEL } from "./cards/draw.ts";

// Drawing needs the WebAssembly of a Worker, so a card is the HTML here.
vi.mock("@runeprofile/image-renderer", () => ({
  renderPng: async (html: string) => new TextEncoder().encode(html),
}));

const run = <A, E>(
  test: Effect.Effect<A, E, Cards>,
  get: (key: string) => Promise<unknown> = async () => null,
) =>
  Effect.provide(
    test,
    Layer.provide(Cards.layer, Bucket.layer({ get } as unknown as R2Bucket)),
  );

const portraitOf = (username: string) =>
  Effect.flatMap(Cards, (cards) => cards.portraitOf(username));
const fileOf = (bytes: Uint8Array<ArrayBuffer>) => ({
  arrayBuffer: async () => bytes.buffer,
});

describe("the portrait", () => {
  it.effect("is of the model they synced", () =>
    Effect.gen(function* () {
      const get = vi.fn(async () => fileOf(new Uint8Array(DEFAULT_MODEL)));
      const portrait = yield* run(portraitOf("Alice"), get);
      assert.match(portrait, /^data:image\/png;base64,/);
      assert.deepStrictEqual(get.mock.calls.flat(), ["alice"]);
      assert.strictEqual(portrait, yield* run(portraitOf("Alice")));
    }),
  );

  it.effect("is of someone else when we can't read theirs", () =>
    Effect.gen(function* () {
      const broken = async () => {
        throw new Error("R2 is down");
      };
      assert.strictEqual(
        yield* run(portraitOf("Alice"), broken),
        yield* run(portraitOf("Alice")),
      );
    }),
  );

  it.effect("isn't there for a model that is broken", () =>
    Effect.gen(function* () {
      const nonsense = async () => fileOf(Uint8Array.of(1, 2, 3));
      const exit = yield* Effect.exit(run(portraitOf("Alice"), nonsense));
      assert.isTrue(Exit.isFailure(exit));
    }),
  );
});

it.effect("a card shows what someone did, and says it too", () =>
  run(
    Effect.gen(function* () {
      const cards = yield* Cards;
      const { png, alt } = yield* cards.draw({
        username: "Alice",
        accountType: accountTypeOf(1),
        badge: "supporter",
        portrait: "data:portrait",
        activity: {
          type: "valuable_drop",
          data: { itemId: 20997, value: 1_400_000_000 },
        },
      });
      assert.strictEqual(alt, "Alice received a valuable drop");
      const html = new TextDecoder().decode(png);
      for (const part of ["Alice", "Twisted bow", "data:portrait"]) {
        assert.include(html, part);
      }
    }),
  ),
);
