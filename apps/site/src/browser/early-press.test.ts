// @vitest-environment happy-dom
import { assert, it } from "@effect/vitest";
import { Effect, Schedule, Schema } from "effect";
import { Component, UiSchema } from "effect/ui";
import { Html, HtmlHydrate, HtmlServer } from "effect/ui/html";
import { vi } from "vitest";

import { PressAgain } from "./early-press.ts";
import { whenNear } from "./when-near.ts";

const Message = UiSchema.TaggedEnum({ Pressed: {} });

const Part = Html.component({
  name: "Part",
  model: Schema.Finite,
  message: Message,
}).make({
  init: () => 0,
  update: ($) => $.model + 1,
  view: (h, count) =>
    h.div
      .onMount(PressAgain())
      .children(h.button.on("click", Message.Pressed()).children(`${count}`)),
});

/** A page of which one part waits for its code. */
const pageWhere = (code: Promise<unknown>) => {
  const LatePart = Component.lazy("LatePart", () =>
    whenNear("part", "0px")
      .then(() => code)
      .then(() => Part),
  );
  return Html.component({
    name: "Page",
    model: Schema.Null,
    message: Schema.Never,
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => h.div.id("part").children(LatePart(h, {})),
  });
};

it.live("presses a button again whose code wasn't there yet", () =>
  Effect.gen(function* () {
    // Without it everything is on the screen.
    vi.stubGlobal("IntersectionObserver", undefined);
    const { html, state } = yield* HtmlServer.renderToHtml(
      pageWhere(Promise.resolve()),
      {},
    );
    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.append(container);
    const button = container.querySelector("button");
    assert(button);

    const code = Promise.withResolvers<void>();
    yield* HtmlHydrate.hydrateEffect(
      pageWhere(code.promise),
      {},
      container,
      state,
    );
    yield* Effect.sleep("20 millis");
    button.click();
    button.click();
    code.resolve();

    const shown = Effect.sync(() => button.textContent);
    yield* shown.pipe(
      Effect.repeat({
        until: (text) => text !== "0",
        schedule: Schedule.spaced("10 millis"),
      }),
      Effect.timeout("2 seconds"),
    );
    yield* Effect.sleep("50 millis");
    assert.strictEqual(yield* shown, "1");
    button.click();
    yield* Effect.sleep("50 millis");
    assert.strictEqual(yield* shown, "2");
  }),
);
