import { assert, describe, it } from "@effect/vitest";
import { Clock, Effect, Fiber, Layer } from "effect";
import { TestClock, TestConsole } from "effect/testing";

import { makeTestWeb } from "../testing/web.ts";
import { Wiki } from "./wiki.ts";

const row = (item: string) => ({
  item_name: item,
  drop_json: JSON.stringify({
    "Dropped from": "Vardorvis#Awakened",
    Rarity: "1/100",
    Rolls: 2,
    "Drop Quantity": "1",
  }),
});
const found = () => Response.json({ bucket: [row("Bow")] });
const busy = (headers = {}) => new Response("busy", { status: 503, headers });

/** Runs until the end, however long it waits in between. */
const ask = Effect.fnUntraced(function* (
  web: ReturnType<typeof makeTestWeb>,
  items: ReadonlyArray<string> = ["Bow"],
) {
  const start = yield* Clock.currentTimeMillis;
  let seconds = 0;
  const fiber = yield* Effect.flatMap(Wiki, (wiki) => wiki.drops(items)).pipe(
    Effect.tap(() =>
      Effect.map(Clock.currentTimeMillis, (now) => {
        seconds = (now - start) / 1000;
      }),
    ),
    Effect.provide(Wiki.layer.pipe(Layer.provide(web.layer))),
    Effect.result,
    Effect.forkChild,
  );
  for (let i = 0; i < 300; i++) yield* TestClock.adjust("1 second");
  return { result: yield* Fiber.join(fiber), seconds };
});

describe("Wiki", () => {
  it.effect("reads drops", () =>
    Effect.gen(function* () {
      const { result } = yield* ask(makeTestWeb(found));
      assert.deepStrictEqual(result._tag === "Success" && result.success, [
        {
          item: "Bow",
          source: "Vardorvis",
          variant: "Awakened",
          rarity: "1/100",
          hasAltRarity: false,
          rolls: 2,
          quantity: "1",
        },
      ]);
    }),
  );

  it.effect("asks for 80 items at a time, a second apart", () =>
    Effect.gen(function* () {
      const web = makeTestWeb(found);
      const items = Array.from({ length: 200 }, (_, i) => `Item ${i}`);
      const { seconds } = yield* ask(web, items);
      assert.strictEqual(web.requests.length, 3);
      assert.strictEqual(seconds, 2);
    }),
  );

  it.effect("waits as long as the wiki asks for", () =>
    Effect.gen(function* () {
      const web = makeTestWeb((_, count) =>
        count === 1 ? busy({ "retry-after": "42" }) : found(),
      );
      const { result, seconds } = yield* ask(web);
      assert.strictEqual(result._tag, "Success");
      assert.isAtLeast(seconds, 42);
      assert.include(
        (yield* TestConsole.warnLines).join(),
        "OSRS Wiki: HTTP 503",
      );
    }),
  );

  const odd: Readonly<Record<string, () => Response>> = {
    "is down": () => busy(),
    "gives a web page": () => new Response("<html>"),
    "gives an error": () => Response.json({ error: "bad query" }),
  };
  for (const [what, answer] of Object.entries(odd)) {
    it.effect(`gives up after three more tries when it ${what}`, () =>
      Effect.gen(function* () {
        const web = makeTestWeb(answer);
        const { result } = yield* ask(web);
        assert.strictEqual(web.requests.length, 4);
        assert.match(
          result._tag === "Failure" ? result.failure.message : "",
          /^OSRS Wiki: /,
        );
      }),
    );
  }

  it.effect("fails on rows it doesn't understand", () =>
    Effect.gen(function* () {
      const { result } = yield* ask(
        makeTestWeb(() => Response.json({ bucket: [{ item_name: "Bow" }] })),
      );
      assert.strictEqual(result._tag, "Failure");
    }),
  );
});
