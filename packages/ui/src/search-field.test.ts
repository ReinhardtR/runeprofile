// @vitest-environment happy-dom
import { assert, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { BrowserHost, Html } from "effect/ui/html";

import { SearchField } from "./search-field.ts";

const Page = Html.component({
  name: "Page",
  model: Schema.Struct({ text: Schema.String }),
  message: UiSchema.TaggedEnum({ Typed: { text: Schema.String } }),
}).make({
  init: () => ({ text: "pear" }),
  update: (_, { text }) => ({ text }),
  view: (h, { text }) =>
    SearchField(h, {
      label: "Find a fruit",
      value: text,
      onType: (text) => ({ _tag: "Typed" as const, text }),
    }),
});

it.live("the button that clears a search puts the cursor in the field", () =>
  Effect.gen(function* () {
    const container = document.createElement("div");
    document.body.replaceChildren(container);
    yield* BrowserHost.mountEffect(Page, {}, container);
    const field = container.querySelector("input");
    container.querySelector("button")?.click();
    yield* Effect.sleep("20 millis");
    assert.strictEqual(field?.value, "");
    assert.isNull(container.querySelector("button"));
    assert.strictEqual(document.activeElement, field);
  }),
);
