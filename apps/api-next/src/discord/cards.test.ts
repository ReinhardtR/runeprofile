import { assert, describe, it } from "@effect/vitest";
import { Effect, Exit, Fiber, Layer } from "effect";
import { TestClock } from "effect/testing";
import { vi } from "vitest";

import { accountTypeOf } from "@runeprofile/domain/account";
import { decodePng } from "@runeprofile/model-renderer/rasterizer";
import { COLLECTION_LOG_ITEM_IDS } from "@runeprofile/runescape/collection-log";

import { Bucket } from "../platform/bucket.ts";
import { itemLabelOf } from "./activity-links.ts";
import { Cards } from "./cards.ts";
import { DEFAULT_MODEL, drawPortrait } from "./cards/draw.ts";
import type { Topic } from "./topics.ts";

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

/** The fifty items of the collection log with the longest names. */
const LONG_NAMES = COLLECTION_LOG_ITEM_IDS.toSorted(
  (a, b) => itemLabelOf(b).length - itemLabelOf(a).length,
).slice(0, 50);

const withCards = <A, E>(
  test: Effect.Effect<A, E, Cards>,
  get: (key: string) => Promise<unknown> = async () => null,
) =>
  Effect.provide(
    test,
    Layer.provide(Cards.layer, Bucket.layer({ get } as unknown as R2Bucket)),
  );

const portraitOf = (username: string) =>
  Cards.use((cards) => cards.portraitOf(username)).pipe(
    Effect.flatMap((portrait) => portrait(231)),
  );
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

/** As high as a player, and wide enough to fill a card. */
const wall = () => {
  const header = new TextEncoder().encode(
    "ply\nformat binary_little_endian 1.0\nelement vertex 4\nelement face 2\nend_header\n",
  );
  const shorts = (...numbers: ReadonlyArray<number>) => [
    ...new Uint8Array(Int16Array.from(numbers).buffer),
  ];
  const corners = [
    [-900, 0],
    [900, 0],
    [900, 200],
    [-900, 200],
  ] as const;
  return Uint8Array.of(
    ...header,
    ...corners.flatMap(([x, z]) => [...shorts(x, 0, z), 200, 90, 90]),
    ...[3, ...shorts(0, 1, 2), 3, ...shorts(0, 2, 3)],
  );
};

it.effect("a portrait is faint behind the text, and has round corners", () =>
  Effect.gen(function* () {
    const portrait = yield* drawPortrait(wall(), 231);
    const bytes = Buffer.from(portrait.split(",")[1] ?? "", "base64");
    const { width, rgba } = yield* Effect.promise(() => decodePng(bytes));
    const alphaAt = (x: number, y: number) => rgba[(y * width + x) * 4 + 3];
    assert.deepStrictEqual(
      [20, 400, 600, 790].map((x) => alphaAt(x, 115)),
      [145, 145, 255, 255],
    );
    assert.deepStrictEqual(
      [0, 11, 788, 799].map((x) => alphaAt(x, 230)),
      [0, 145, 255, 0],
    );
  }),
);

it.effect("the model is read once for cards of any height", () =>
  Effect.gen(function* () {
    const get = vi.fn(async () => null);
    const [low, high, again] = yield* withCards(
      Effect.gen(function* () {
        const cards = yield* Cards;
        const portrait = yield* cards.portraitOf("Alice");
        return yield* Effect.all([portrait(231), portrait(400), portrait(231)]);
      }),
      get,
    );
    assert.lengthOf(get.mock.calls, 1);
    assert.strictEqual(low, again);
    assert.notStrictEqual(low, high);
  }),
);

describe("a card", () => {
  const draw = Effect.fnUntraced(
    function* (topic: Topic) {
      const cards = yield* Cards;
      const { png, alt } = yield* cards.draw({
        username: "Alice",
        accountType: accountTypeOf(1),
        badge: "supporter",
        portrait: (height) => Effect.succeed(`data:portrait-${height}`),
        topic,
      });
      return { alt, html: new TextDecoder().decode(png) };
    },
    (effect) => withCards(effect),
  );

  it.effect("shows what someone did, and says it too", () =>
    Effect.gen(function* () {
      const { alt, html } = yield* draw({
        type: "valuable_drop",
        data: { itemId: 20997, value: 1_400_000_000 },
      });
      assert.strictEqual(alt, "Alice received a valuable drop");
      for (const part of ["Alice", "Twisted bow", "data:portrait-231"]) {
        assert.include(html, part);
      }
    }),
  );

  it.effect("shows many levels, and says which", () =>
    Effect.gen(function* () {
      const { alt, html } = yield* draw({
        type: "many_levels",
        activities: [
          { type: "level_up", data: { name: "Attack", level: 75 } },
          { type: "level_up", data: { name: "Slayer", level: 99 } },
        ],
      });
      assert.strictEqual(
        alt,
        "Alice reached 2 new levels: Attack 75, Slayer 99",
      );
      for (const part of ["Levels", "+2", ">75<", ">99<"]) {
        assert.include(html, part);
      }
    }),
  );

  it.effect("is higher for more items, and names what fits", () =>
    Effect.gen(function* () {
      const drawItems = (itemIds: ReadonlyArray<number>) =>
        draw({
          type: "many_items",
          activities: itemIds.map((itemId) => ({
            type: "new_item_obtained",
            data: { itemId },
          })),
        });
      const few = yield* drawItems(LONG_NAMES.slice(0, 8));
      assert.include(few.html, "data:portrait-239");
      const many = yield* drawItems(LONG_NAMES);
      assert.include(many.html, "data:portrait-552");
      assert.include(many.html, "+50");

      // Discord refuses more.
      assert.isAtMost(many.alt.length, 1024);
      const [, named = "", left] =
        /^Alice filled 50 collection log slots: (.*) and (\d+) more$/.exec(
          many.alt,
        ) ?? [];
      const names = LONG_NAMES.map(itemLabelOf);
      const shown = 50 - Number(left);
      assert.strictEqual(named, names.slice(0, shown).join(", "));
      assert.isAbove(many.alt.length + (names[shown]?.length ?? 0), 1024);
    }),
  );
});
