// @vitest-environment happy-dom
import { assert, describe, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { BrowserHost, Html } from "effect/ui/html";
import { vi } from "vitest";

import { TakeCursor } from "./take-cursor.ts";

const Field = Html.component({
  name: "Field",
  props: Schema.Struct({ text: Schema.String, autofocus: Schema.Boolean }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    h.input
      .attrs({
        "aria-label": "Name",
        value: h.props.text,
        autofocus: h.props.autofocus ? "" : undefined,
      })
      .onMount(TakeCursor()),
});

const cursorAfter = Effect.fnUntraced(function* (options: {
  readonly text: string;
  readonly hasMouse: boolean;
  readonly autofocus?: boolean;
}) {
  const pointer = window.matchMedia("all");
  Object.defineProperty(pointer, "matches", {
    configurable: true,
    value: options.hasMouse,
  });
  vi.spyOn(window, "matchMedia").mockReturnValue(pointer);
  const container = document.createElement("div");
  document.body.replaceChildren(container);
  const { autofocus = false, text } = options;
  yield* BrowserHost.mountEffect(Field, { text, autofocus }, container);
  yield* Effect.yieldNow;
  const field = document.activeElement;
  return field instanceof HTMLInputElement ? field.selectionStart : "nowhere";
});

describe("the cursor", () => {
  it.live("is behind a name that is there already", () =>
    Effect.gen(function* () {
      const cursor = yield* cursorAfter({ text: "Exampel", hasMouse: true });
      assert.strictEqual(cursor, 7);
    }),
  );

  it.live("is in an empty field that asks for it, as Firefox forgets", () =>
    Effect.gen(function* () {
      const options = { text: "", hasMouse: true };
      assert.strictEqual(yield* cursorAfter(options), "nowhere");
      const cursor = yield* cursorAfter({ ...options, autofocus: true });
      assert.strictEqual(cursor, 0);
    }),
  );

  it.live("doesn't bring up the keyboard of a phone", () =>
    Effect.gen(function* () {
      const cursor = yield* cursorAfter({ text: "Exampel", hasMouse: false });
      assert.strictEqual(cursor, "nowhere");
    }),
  );
});
