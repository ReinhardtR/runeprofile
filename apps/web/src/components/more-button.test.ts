// @vitest-environment happy-dom
import { assert, it } from "@effect/vitest";
import { Array, Effect, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { BrowserHost, Html } from "effect/ui/html";

import { MoreButton } from "./more-button.ts";

const Page = Html.component({
  name: "Page",
  model: Schema.Struct({ pages: Schema.Finite }),
  message: UiSchema.TaggedEnum({ AskedForMore: {} }),
}).make({
  init: () => ({ pages: 1 }),
  update: ($) => ({ pages: $.model.pages + 1 }),
  view: (h, { pages }) =>
    h.main.children(
      Array.range(1, pages * 2).map((n) =>
        h.a.key(`${n}`).attr("href", `#${n}`).children(`Clan ${n}`),
      ),
      MoreButton(h, {
        more: pages < 3 ? { _tag: "Available" } : { _tag: "End" },
        onClick: { _tag: "AskedForMore" },
      }),
      h.a.attr("href", "#last").children("Something else"),
    ),
});

it.live("the last of a list goes on at the first of what came", () =>
  Effect.gen(function* () {
    const container = document.createElement("div");
    document.body.replaceChildren(container);
    yield* BrowserHost.mountEffect(Page, {}, container);
    const more = Effect.gen(function* () {
      const button = container.querySelector("button");
      button?.focus();
      button?.click();
      yield* Effect.sleep("20 millis");
      return document.activeElement?.textContent;
    });
    assert.strictEqual(yield* more, "Show more");
    assert.strictEqual(yield* more, "Clan 5");
  }),
);
