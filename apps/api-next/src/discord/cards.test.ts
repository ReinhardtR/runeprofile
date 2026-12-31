import { assert, describe, it } from "@effect/vitest";
import { Effect, Exit, Fiber, Layer } from "effect";
import { TestClock } from "effect/testing";
import { vi } from "vitest";

import { accountTypeOf } from "@runeprofile/domain/account";

import { Bucket } from "../platform/bucket.ts";
import { Cards } from "./cards.ts";
import { DEFAULT_MODEL } from "./cards/draw.ts";

// Drawing needs the WebAssembly of a Worker, so a card is the HTML here.
vi.mock("@runeprofile/image-renderer", () => ({
  renderPng: async (html: string) => new TextEncoder().encode(html),
}));

/** A file with only this description of a model in it, and no numbers. */
const glbOf = (model: object) => {
  const json = JSON.stringify(model);
  const text = new TextEncoder().encode(
    json.padEnd(Math.ceil(json.length / 4) * 4),
  );
  const file = new Uint8Array(20 + text.length);
  const header = [0x46546c67, 2, file.length, text.length, 0x4e4f534a];
  file.set(new Uint8Array(Uint32Array.from(header).buffer));
  file.set(text, 20);
  return file;
};
/** Each part has the next one twice, which makes a billion. */
const NESTED = glbOf({
  scenes: [{ nodes: [0] }],
  nodes: Array.from({ length: 30 }, (_, i) => ({ children: [i + 1, i + 1] })),
});
/** A million parts, none of which is anything to draw. */
const nothingOften = (
  part: { readonly children: number[] } | { readonly mesh: number },
) =>
  glbOf({
    scenes: [{ nodes: [0] }],
    nodes: [{ children: Array.from({ length: 200 }, () => 1) }, part],
    meshes: [
      {
        primitives: Array.from({ length: 5_000 }, () => ({
          attributes: {},
          mode: 0,
        })),
      },
    ],
  });
const MISSING_PARTS = nothingOften({
  children: Array.from({ length: 5_000 }, () => 9),
});
const PARTS_WITHOUT_FACES = nothingOften({ mesh: 0 });
const HUGE = glbOf({
  scenes: [{ nodes: [0] }],
  nodes: [{ mesh: 0 }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
  accessors: [{ componentType: 5126, count: 1e9, type: "VEC3" }],
});
const HUGE_PLY = new TextEncoder().encode(
  "ply\nformat binary_little_endian 1.0\nelement vertex 400000000\nelement face 1\nend_header\n",
);

const withCards = <A, E>(
  test: Effect.Effect<A, E, Cards>,
  get: (key: string) => Promise<unknown> = async () => null,
) =>
  Effect.provide(
    test,
    Layer.provide(Cards.layer, Bucket.layer({ get } as unknown as R2Bucket)),
  );

const portraitOf = (username: string) =>
  Cards.use((cards) => cards.portraitOf(username));
const fileOf = (bytes: Uint8Array<ArrayBuffer>) => ({
  arrayBuffer: async () => bytes.buffer,
});

describe("the portrait", () => {
  it.effect("is of the model they synced", () =>
    Effect.gen(function* () {
      const get = vi.fn(async () => fileOf(new Uint8Array(DEFAULT_MODEL)));
      const portrait = yield* withCards(portraitOf("Alice"), get);
      assert.match(portrait, /^data:image\/png;base64,/);
      assert.deepStrictEqual(get.mock.calls.flat(), ["alice"]);
      assert.strictEqual(portrait, yield* withCards(portraitOf("Alice")));
    }),
  );

  it.effect("is of someone else when we can't read theirs", () =>
    Effect.gen(function* () {
      const broken = async () => {
        throw new Error("R2 is down");
      };
      assert.strictEqual(
        yield* withCards(portraitOf("Alice"), broken),
        yield* withCards(portraitOf("Alice")),
      );
    }),
  );

  it.effect("is of someone else when theirs takes too long to read", () =>
    Effect.gen(function* () {
      const portrait = yield* Effect.forkChild(
        withCards(portraitOf("Alice"), async () => ({
          arrayBuffer: () => Promise.race([]),
        })),
      );
      yield* TestClock.adjust("3 seconds");
      assert.strictEqual(
        yield* Fiber.join(portrait),
        yield* withCards(portraitOf("Alice")),
      );
    }),
  );

  it.effect.each([
    ["is broken", Uint8Array.of(1, 2, 3)],
    ["repeats itself without end", NESTED],
    ["repeats parts that aren't there", MISSING_PARTS],
    ["repeats parts that we don't draw", PARTS_WITHOUT_FACES],
    ["has more numbers than the file has room for", HUGE],
    ["is an old one that says it is huge", HUGE_PLY],
  ] as const)("isn't there for a model that %s", ([, model]) =>
    Effect.gen(function* () {
      const get = async () => fileOf(new Uint8Array(model));
      const exit = yield* Effect.exit(withCards(portraitOf("Alice"), get));
      assert.isTrue(Exit.isFailure(exit));
    }),
  );
});

it.effect("a card shows what someone did, and says it too", () =>
  withCards(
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
