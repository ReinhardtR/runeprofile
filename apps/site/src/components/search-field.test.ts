// @vitest-environment happy-dom
import { assert, describe, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { BrowserHost, Html } from "effect/ui/html";
import { vi } from "vitest";

import { TakeCursor } from "./search-field.ts";

const Field = Html.component({
  name: "Field",
  props: Schema.Struct({ text: Schema.String }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    h.input
      .attrs({ "aria-label": "Name", value: h.props.text })
      .onMount(TakeCursor()),
});

const cursorAfter = Effect.fnUntraced(function* (options: {
  readonly text: string;
  readonly hasMouse: boolean;
}) {
  const pointer = window.matchMedia("all");
  Object.defineProperty(pointer, "matches", {
    configurable: true,
    value: options.hasMouse,
  });
  vi.spyOn(window, "matchMedia").mockReturnValue(pointer);
  const container = document.createElement("div");
  document.body.replaceChildren(container);
  yield* BrowserHost.mountEffect(Field, { text: options.text }, container);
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

  it.live("doesn't bring up the keyboard of a phone", () =>
    Effect.gen(function* () {
      const cursor = yield* cursorAfter({ text: "Exampel", hasMouse: false });
      assert.strictEqual(cursor, "nowhere");
    }),
  );
});
