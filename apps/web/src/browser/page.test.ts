// @vitest-environment happy-dom
import { assert, expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { BrowserHost, Html, HtmlHydrate, HtmlServer } from "effect/ui/html";
import { afterEach, beforeEach, vi } from "vitest";

import { ReloadForCode, brokenPage, page } from "./page.ts";

const Page = Html.component({
  name: "Page",
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => h.div.onMount(ReloadForCode()),
});

const asked = vi.fn();
beforeEach(() => window.addEventListener("code-missing", asked));
afterEach(() => {
  window.removeEventListener("code-missing", asked);
  asked.mockClear();
});

const settle = Effect.sleep("50 millis");

it.live("asks for missing code once there is a connection", () =>
  Effect.gen(function* () {
    const onLine = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const container = document.createElement("div");
    document.body.append(container);
    yield* BrowserHost.mountEffect(Page, {}, container);
    yield* settle;
    expect(asked).not.toHaveBeenCalled();

    onLine.mockReturnValue(true);
    window.dispatchEvent(new Event("online"));
    yield* settle;
    expect(asked).toHaveBeenCalledTimes(1);
  }),
);

const Story = Html.component({
  name: "Story",
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => h.p.children("A story to read"),
});

const Message = UiSchema.TaggedEnum({ PressedNext: {} });

/** A story, with a button to the next one. */
const siteWhere = (load: () => Promise<typeof Story>) => {
  const StoryPage = page("StoryPage", load);
  return Html.component({
    name: "Site",
    model: Schema.Finite,
    message: Message,
  }).make({
    init: () => 0,
    update: ($) => $.model + 1,
    view: (h, number) =>
      h.div.children(
        h.button.on("click", Message.PressedNext()),
        StoryPage(h, {
          key: `${number}`,
          fallback: brokenPage(h, StoryPage),
        }),
      ),
  });
};

/** What the server sent, in a browser that gets the code from `load`. */
const openSite = Effect.fnUntraced(function* (
  load: () => Promise<typeof Story>,
) {
  const { html, state } = yield* HtmlServer.renderToHtml(
    siteWhere(() => Promise.resolve(Story)),
    {},
  );
  document.body.innerHTML = `<div id="app">${html}</div><script type="application/json" id="state">${JSON.stringify(state)}</script>`;
  const app = yield* Effect.fromNullishOr(document.getElementById("app"));
  yield* HtmlHydrate.hydrateEffect(siteWhere(load), {}, app, state);
  yield* settle;
});

const pressNext = Effect.andThen(
  Effect.sync(() => document.querySelector("button")?.click()),
  settle,
);

const missing = () => Promise.reject(new TypeError("Failed to fetch"));

it.live("leaves what the server sent when its code can't be loaded", () =>
  Effect.gen(function* () {
    yield* openSite(missing);
    expect(asked).toHaveBeenCalledTimes(1);
    assert.include(document.body.innerText, "A story to read");

    yield* pressNext;
    assert.notInclude(document.body.innerText, "A story to read");
    assert.include(document.body.innerText, "Couldn't load this page");
  }),
);

it.live("tries again once the code is needed", () =>
  Effect.gen(function* () {
    const load = vi.fn(() => Promise.resolve(Story));
    load.mockImplementationOnce(missing);
    yield* openSite(load);
    expect(load).toHaveBeenCalledTimes(1);

    yield* pressNext;
    expect(load).toHaveBeenCalledTimes(2);
    assert.include(document.body.innerText, "A story to read");
  }),
);
