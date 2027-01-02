// @vitest-environment happy-dom
import { assert, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html, HtmlHydrate, HtmlServer } from "effect/ui/html";
import { beforeEach, vi } from "vitest";

import { PressAgain } from "./early-press.ts";
import { lazyPart } from "./lazy-part.ts";
import { whenNear } from "./when-near.ts";

const Message = UiSchema.TaggedEnum({ Pressed: {} });

const Counter = Html.component({
  name: "Counter",
  props: Schema.Struct({ name: Schema.String }),
  model: Schema.Finite,
  message: Message,
}).make({
  init: () => 0,
  update: ($) => $.model + 1,
  view: (h, count) =>
    h.div
      .onMount(PressAgain())
      .children(
        h.button
          .id(h.props.name)
          .on("click", Message.Pressed())
          .children(`${count}`),
      ),
});

/** A page with two counters that wait for their code, and a way to restart. */
const pageWhere = (code: Promise<unknown>) => {
  const Late = lazyPart("Late", () =>
    whenNear("part", "0px")
      .then(() => code)
      .then(() => Counter),
  );
  return Html.component({
    name: "Page",
    model: Schema.Finite,
    message: Message,
  }).make({
    init: () => 0,
    update: ($) => $.model + 1,
    view: (h, restarts) =>
      h.div.children(
        h.button.id("restart").on("click", Message.Pressed()),
        h.div
          .id("part")
          .children(
            ["one", "two"].map((name) =>
              Late(h, { key: `${name} ${restarts}`, props: { name } }),
            ),
          ),
      ),
  });
};

const button = (id: string) =>
  Effect.fromNullishOr(document.getElementById(id)).pipe(Effect.orDie);
const press = (id: string) =>
  Effect.andThen(button(id), (button) => {
    button.click();
    return Effect.sleep("30 millis");
  });
const counts = Effect.forEach(["one", "two"], (id) =>
  Effect.map(button(id), ({ textContent }) => textContent),
);

/** What the server sent. The code comes with `arrive`. */
const openPage = Effect.gen(function* () {
  const { html, state } = yield* HtmlServer.renderToHtml(
    pageWhere(Promise.resolve()),
    {},
  );
  const container = document.createElement("div");
  container.innerHTML = html;
  document.body.replaceChildren(container);
  const code = Promise.withResolvers<void>();
  yield* HtmlHydrate.hydrateEffect(
    pageWhere(code.promise),
    {},
    container,
    state,
  );
  yield* Effect.sleep("30 millis");
  const arrive = Effect.suspend(() => {
    code.resolve();
    return Effect.sleep("100 millis");
  });
  return { arrive };
});

// Without it everything is on the screen.
beforeEach(() => vi.stubGlobal("IntersectionObserver", undefined));

it.live("does the last click in each part once its code is there", () =>
  Effect.gen(function* () {
    const { arrive } = yield* openPage;
    yield* press("one");
    yield* press("one");
    yield* press("two");
    assert.deepStrictEqual(yield* counts, ["0", "0"]);
    yield* arrive;
    assert.deepStrictEqual(yield* counts, ["1", "1"]);
  }),
);

it.live("never does a click again that worked", () =>
  Effect.gen(function* () {
    const { arrive } = yield* openPage;
    yield* press("one");
    yield* arrive;
    yield* press("one");
    yield* press("two");
    assert.deepStrictEqual(yield* counts, ["2", "1"]);
    yield* press("restart");
    assert.deepStrictEqual(yield* counts, ["0", "0"]);
  }),
);
