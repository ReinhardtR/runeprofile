import { assert, layer } from "@effect/vitest";
import { Effect, Option } from "effect";
import { KeyValueStore } from "effect/persistence";

import {
  storeDraft,
  storeReturnPath,
  takeDraft,
  takeReturnPath,
} from "../customize/tab-storage.ts";
import { storedIn } from "./storage.ts";

const blocked = storedIn(() => {
  throw new DOMException("Access is denied", "SecurityError");
});

const full = storedIn(() => ({
  length: 0,
  key: () => null,
  getItem: () => null,
  setItem: () => {
    throw new DOMException("No room left", "QuotaExceededError");
  },
  removeItem: () => {},
  clear: () => {},
}));

layer(blocked)("when the browser blocks storage", (it) => {
  it.effect("keeps things for as long as the page is open", () =>
    Effect.gen(function* () {
      const store = yield* KeyValueStore.KeyValueStore;
      yield* store.set("character-animation", "false");
      assert.strictEqual(yield* store.get("character-animation"), "false");
    }),
  );
});

layer(full)("when there is no room left", (it) => {
  it.effect("still goes to Patreon and back", () =>
    Effect.gen(function* () {
      const store = yield* KeyValueStore.KeyValueStore;
      yield* storeReturnPath(store, "/customize/clan");
      yield* storeDraft(store, { nameEffect: "blood" });
      assert.isUndefined(yield* takeReturnPath(store));
      assert.isTrue(Option.isNone(yield* takeDraft(store)));
    }),
  );
});

layer(KeyValueStore.layerMemory)("a look that wasn't saved yet", (it) => {
  it.effect("comes back once, and never as nonsense", () =>
    Effect.gen(function* () {
      const store = yield* KeyValueStore.KeyValueStore;
      yield* storeDraft(store, { nameEffect: "blood" });
      assert.deepStrictEqual(
        yield* takeDraft(store),
        Option.some({ nameEffect: "blood" }),
      );
      assert.isTrue(Option.isNone(yield* takeDraft(store)));
      yield* store.set("customize-draft", "{");
      assert.isTrue(Option.isNone(yield* takeDraft(store)));
    }),
  );
});
