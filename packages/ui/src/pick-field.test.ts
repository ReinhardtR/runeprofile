import { layer } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { pickField } from "./pick-field.ts";

const GemField = pickField({
  name: "GemField",
  items: [
    { value: "7", label: "Uncut ruby" },
    { value: "20", label: "Ruby" },
    { value: "21", label: "Smith's ruby" },
    { value: "30", label: "Diamond (3)" },
    ...Array.from({ length: 60 }, (_, index) => ({
      value: `${100 + index}`,
      label: `Pebble ${index}`,
    })),
  ],
  iconOf: (value) => `/${value}.png`,
});

const Message = UiSchema.TaggedEnum({ Picked: { value: Schema.String } });

const Form = Html.component({
  name: "Form",
  props: Schema.Struct({ value: Schema.String }),
  model: Schema.Struct({ value: Schema.String }),
  message: Message,
}).make({
  init: ($) => ({ value: $.props.value }),
  update: { Picked: (_, { value }) => ({ value }) },
  view: (h, { value }) =>
    h.div.children(
      GemField(h, {
        key: "gem",
        props: { label: "Gem", value },
        onEmit: { Picked: (event) => Message.Picked(event) },
      }),
      h.output.attr("aria-label", "Saved").children(value),
    ),
});

const field = HtmlLocator.role("combobox", { name: "Gem" });
const options = HtmlLocator.role("option");
const option = (name: string) => HtmlLocator.role("option", { name });

const open = Effect.fnUntraced(function* (value = "") {
  const play = yield* HtmlPlay.make(Form, { value });
  yield* play.focus(field);
  return {
    play,
    saved: play.expect(HtmlLocator.label("Saved")),
    key: (key: string) => play.press(key),
    found: Effect.fnUntraced(function* (names: ReadonlyArray<string>) {
      yield* play.expect(options).toHaveCount(names.length);
      for (const name of names) yield* play.expect(option(name)).toExist();
    }),
  };
});

layer(TestHost.layer(), { buildPerTest: true })("a pick field", (it) => {
  it.effect("finds a part of a name, the closest first", () =>
    Effect.gen(function* () {
      const { found, key, play, saved } = yield* open();
      yield* play.type(field, "RUB");
      yield* found(["Ruby 20", "Uncut ruby 7", "Smith's ruby 21"]);
      yield* key("Enter");
      yield* saved.toHaveText("20");
      yield* play.expect(field).toHaveValue("Ruby");
      yield* play.expect(options).toBeAbsent();
    }),
  );

  it.effect("goes through what it found with the arrow keys", () =>
    Effect.gen(function* () {
      const { key, play, saved } = yield* open();
      yield* play.type(field, "ruby");
      yield* key("ArrowDown");
      yield* key("Enter");
      yield* saved.toHaveText("7");
    }),
  );

  it.effect("finds a name without its signs, and its words in any order", () =>
    Effect.gen(function* () {
      const { found, play } = yield* open();
      yield* play.type(field, "smiths");
      yield* found(["Smith's ruby 21"]);
      yield* play.type(field, "ruby uncut");
      yield* found(["Uncut ruby 7"]);
      yield* play.type(field, "diamond 3");
      yield* found(["Diamond (3) 30"]);
    }),
  );

  it.effect("finds a number, also one that it doesn't know", () =>
    Effect.gen(function* () {
      const { found, key, play, saved } = yield* open();
      yield* play.type(field, "21");
      yield* found(["Smith's ruby 21", "Pebble 21 121"]);
      yield* key("Enter");
      yield* saved.toHaveText("21");

      yield* play.type(field, "99999");
      yield* found(["Number 99999 99999"]);
      yield* key("Enter");
      yield* saved.toHaveText("99999");
      yield* play.expect(field).toHaveValue("Number 99999");
    }),
  );

  it.effect("keeps what was picked when nothing else is", () =>
    Effect.gen(function* () {
      const { key, play, saved } = yield* open("20");
      yield* play.expect(field).toHaveValue("Ruby");
      yield* play.type(field, "zzz");
      yield* play.expect(Locator.text("Nothing has that name")).toExist();
      yield* key("Escape");
      yield* play.expect(field).toHaveValue("Ruby");
      yield* saved.toHaveText("20");

      yield* key("Escape");
      yield* play.expectIgnored();
      yield* play.expect(field).toHaveValue("Ruby");
      yield* saved.toHaveText("20");

      yield* play.type(field, "");
      yield* saved.toHaveText("");
    }),
  );

  it.effect("says that there are more than it shows", () =>
    Effect.gen(function* () {
      const { play } = yield* open();
      yield* play.type(field, "pebble");
      yield* play.expect(options).toHaveCount(50);
      yield* play.expect(Locator.text(/^The first 50 of 60\./)).toExist();
    }),
  );
});
