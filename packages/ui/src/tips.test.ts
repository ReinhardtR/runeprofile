// @vitest-environment happy-dom
import { assert, describe, it } from "@effect/vitest";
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
    h.div.children(
      Tips(h, {
        props: { closeOnClick: false, opensOnTap: true },
        view: (tips) =>
          h.div.children(
            tips.trigger(h.button.id("pet")).children("Pet"),
            tips.trigger(h.button.id("quest")).children("Quest"),
            tips.trigger(h.a.id("item").attr("href", "#wiki")).children("Item"),
            h.p.id("other").children("Other"),
            tips
              .positioner(h.div)
              .children(
                tips
                  .popup(h.div)
                  .children(
                    `About ${tips.shownId}`,
                    tips.isTapped &&
                      h.a.id("wiki").attr("href", "#wiki").children(", wiki"),
                  ),
              ),
          ),
      }),
      Tips(h, {
        key: "links",
        props: {},
        view: (tips) =>
          tips
            .trigger(h.a.id("link").attr("href", "#link"))
            .children("Somewhere else"),
      }),
    ),
});

const openPage = Effect.gen(function* () {
  const { html, state } = yield* HtmlServer.renderToHtml(Pictures, {});
  const container = document.createElement("div");
  container.innerHTML = html;
  document.body.replaceChildren(container);
  yield* HtmlHydrate.hydrateEffect(Pictures, {}, container, state);
});

const shownTip = () =>
  document.querySelector("[data-side][data-open]")?.textContent;

const sender = (element: Element, pointerType: string) => (type: string) =>
  element.dispatchEvent(
    new PointerEvent(type, { bubbles: true, cancelable: true, pointerType }),
  );

/** What a click does, and whether the browser still follows a link. */
const click = (element: Element, detail = 1) =>
  element.dispatchEvent(
    new MouseEvent("click", { bubbles: true, cancelable: true, detail }),
  );

/** All a browser does for a finger, in the order in which it does it. */
const tap = Effect.fnUntraced(function* (id: string) {
  const element = yield* Effect.fromNullishOr(document.getElementById(id));
  const send = sender(element, "touch");
  ["pointerover", "pointerenter", "pointerdown", "pointerup"].forEach(send);
  ["pointerout", "pointerleave"].forEach(send);
  // An iPhone does the rest only for something that can be pressed.
  const isPressable = ["A", "BUTTON"].includes(element.tagName);
  if (isPressable) {
    send("mousedown");
    // happy-dom takes it for the focus of a keyboard.
    vi.spyOn(element, "matches").mockReturnValue(false);
    element.focus();
  }
  const isFollowed = isPressable && click(element);
  yield* Effect.sleep("30 millis");
  return { tip: shownTip(), isFollowed };
});

describe("a finger", () => {
  it.live("gets to know what a picture is", () =>
    Effect.gen(function* () {
      yield* openPage;
      for (const id of ["pet", "quest", "pet", "pet"]) {
        const { tip } = yield* tap(id);
        assert.strictEqual(tip, `About ${id}, wiki`);
      }
      assert.isUndefined((yield* tap("other")).tip);
    }),
  );

  it.live("gets the tip of a link first, and the link in it", () =>
    Effect.gen(function* () {
      yield* openPage;
      const shown = { tip: "About item, wiki", isFollowed: false };
      assert.deepStrictEqual(yield* tap("item"), shown);
      assert.deepStrictEqual(yield* tap("item"), shown);

      const followed = { tip: "About item, wiki", isFollowed: true };
      assert.deepStrictEqual(yield* tap("wiki"), followed);
      assert.isUndefined((yield* tap("other")).tip);
    }),
  );

  it.live("follows a link that doesn't say otherwise", () =>
    Effect.gen(function* () {
      yield* openPage;
      assert.isTrue((yield* tap("link")).isFollowed);
    }),
  );
});

describe("a link with a tip that opens on a tap", () => {
  const openLink = openPage.pipe(
    Effect.andThen(() => Effect.fromNullishOr(document.getElementById("item"))),
  );

  it.live("still goes somewhere for a mouse", () =>
    Effect.gen(function* () {
      const link = yield* openLink;
      const send = sender(link, "mouse");
      ["pointerover", "pointerenter", "pointerdown"].forEach(send);
      assert.isTrue(click(link));
    }),
  );

  it.live("still goes somewhere for a keyboard", () =>
    Effect.gen(function* () {
      const link = yield* openLink;
      assert.isTrue(click(link, 0));
    }),
  );
});

it.live("Escape closes a tip that was tapped", () =>
  Effect.gen(function* () {
    yield* openPage;
    yield* tap("item");
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    yield* Effect.sleep("30 millis");
    assert.isUndefined(shownTip());
  }),
);
