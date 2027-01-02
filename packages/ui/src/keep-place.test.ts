// @vitest-environment happy-dom
import { assert, describe, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { BrowserHost, Html } from "effect/ui/html";

import { KeepPlace } from "./keep-place.ts";

const Message = UiSchema.TaggedEnum({
  TookOut: { name: Schema.String },
  Waited: {},
  Asked: {},
  Finished: {},
});

const Answer = Command.make("Answer", {}, () =>
  Effect.as(Effect.sleep("30 millis"), Message.Finished()),
);

/** Nothing can be pressed while someone is taken out. */
const Players = Html.component({
  name: "Players",
  model: Schema.Struct({
    names: Schema.Array(Schema.String),
    isBusy: Schema.Boolean,
    isAsking: Schema.Boolean,
  }),
  message: Message,
}).make({
  init: () => ({
    names: ["Example", "Ex Iron", "Ex Maxed"],
    isBusy: false,
    isAsking: false,
  }),
  update: {
    TookOut: ($, { name }) =>
      $.evolve({
        names: $.model.names.filter((other) => other !== name),
        isBusy: true,
      }).run(Answer.make()),
    Waited: ($) => $.evolve({ isBusy: true }).run(Answer.make()),
    Asked: ($) => $.evolve({ isAsking: !$.model.isAsking }),
    Finished: ($) => $.evolve({ isBusy: false }),
  },
  view: (h, { names, isBusy, isAsking }) =>
    h.main.onMount(KeepPlace()).children(
      h.button
        .key("wait")
        .disabled(isBusy)
        .on("click", Message.Waited())
        .children("Wait"),
      h.button.key("ask").on("click", Message.Asked()).children("Ask"),
      names.map((name) =>
        h.button
          .key(name)
          .disabled(isBusy)
          .on("click", Message.TookOut({ name }))
          .children(name),
      ),
      isAsking &&
        h.div
          .key("dialog")
          .attr("role", "dialog")
          .children(
            h.button
              .disabled(isBusy)
              .on("click", Message.Waited())
              .children("Yes"),
            h.button.on("click", Message.Asked()).children("No"),
          ),
    ),
});

const openPage = Effect.gen(function* () {
  const container = document.createElement("div");
  document.body.replaceChildren(container);
  yield* BrowserHost.mountEffect(Players, {}, container);
  return Effect.fnUntraced(function* (text: string) {
    const button = [...container.querySelectorAll("button")].find(
      ({ textContent }) => textContent === text,
    );
    button?.focus();
    button?.click();
    yield* Effect.sleep("10 millis");
    // A browser takes the focus from a button that can't be pressed.
    button?.blur();
  });
});
const settle = Effect.sleep("60 millis");

const focused = () => document.activeElement?.textContent;

describe("KeepPlace", () => {
  it.live("goes on at the next one when what was pressed is gone", () =>
    Effect.gen(function* () {
      const press = yield* openPage;
      yield* press("Ex Iron");
      yield* settle;
      assert.strictEqual(focused(), "Ex Maxed");
    }),
  );

  it.live("goes on at the one before when nothing comes after it", () =>
    Effect.gen(function* () {
      const press = yield* openPage;
      yield* press("Ex Maxed");
      yield* settle;
      assert.strictEqual(focused(), "Ex Iron");
    }),
  );

  it.live("comes back to what couldn't be pressed for a while", () =>
    Effect.gen(function* () {
      const press = yield* openPage;
      yield* press("Wait");
      yield* settle;
      assert.strictEqual(focused(), "Wait");
    }),
  );

  it.live("stays in a dialog while that is open, and then goes back", () =>
    Effect.gen(function* () {
      const press = yield* openPage;
      yield* press("Ask");
      yield* press("Yes");
      yield* settle;
      assert.strictEqual(focused(), "Yes");
      yield* press("No");
      yield* settle;
      assert.strictEqual(focused(), "Ask");
    }),
  );

  it.live("leaves who went somewhere else alone", () =>
    Effect.gen(function* () {
      const press = yield* openPage;
      yield* press("Ex Iron");
      document.body.click();
      yield* settle;
      assert.strictEqual(document.activeElement, document.body);
    }),
  );
});
