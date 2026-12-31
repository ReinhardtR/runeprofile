// @vitest-environment happy-dom
import { assert, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { Html, HtmlHydrate, HtmlServer } from "effect/ui/html";
import { vi } from "vitest";

import { Tips } from "./tips.ts";

const Pictures = Html.component({
  name: "Pictures",
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    Tips(h, {
      props: { closeOnClick: false },
      view: (tips) =>
        h.div.children(
          tips.trigger(h.button.id("pet")).children("Pet"),
          tips.trigger(h.button.id("quest")).children("Quest"),
          h.button.id("other").children("Other"),
          tips
            .positioner(h.div)
            .children(tips.popup(h.div).children(`About ${tips.shownId}`)),
        ),
    }),
});

const openPage = Effect.gen(function* () {
  const { html, state } = yield* HtmlServer.renderToHtml(Pictures, {});
  const container = document.createElement("div");
  container.innerHTML = html;
  document.body.replaceChildren(container);
  yield* HtmlHydrate.hydrateEffect(Pictures, {}, container, state);
});

/** All a browser does for a finger, in the order in which it does it. */
const tap = Effect.fnUntraced(function* (id: string) {
  const element = yield* Effect.fromNullishOr(document.getElementById(id));
  const send = (type: string) =>
    element.dispatchEvent(
      new PointerEvent(type, { bubbles: true, pointerType: "touch" }),
    );
  ["pointerover", "pointerenter", "pointerdown", "pointerup"].forEach(send);
  ["pointerout", "pointerleave", "mousedown"].forEach(send);
  // happy-dom takes it for the focus of a keyboard.
  vi.spyOn(element, "matches").mockReturnValue(false);
  element.focus();
  element.click();
  yield* Effect.sleep("30 millis");
  return document.querySelector("[data-side][data-open]")?.textContent;
});

it.live("tells what a picture is after a tap", () =>
  Effect.gen(function* () {
    yield* openPage;
    assert.strictEqual(yield* tap("pet"), "About pet");
    assert.strictEqual(yield* tap("quest"), "About quest");
    assert.strictEqual(yield* tap("pet"), "About pet");
    assert.strictEqual(yield* tap("pet"), "About pet");
    assert.isUndefined(yield* tap("other"));
  }),
);
