import { Effect, Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { failed, succeeded } from "./toasts.ts";

const Message = UiSchema.TaggedEnum({
  ClickedCopy: {},
  SucceededCopy: {},
  FailedCopy: {},
});

const Copy = Command.make(
  "Copy",
  { args: { value: Schema.String } },
  ({ value }) =>
    Effect.tryPromise(() => navigator.clipboard.writeText(value)).pipe(
      Effect.match({
        onSuccess: () => Message.SucceededCopy(),
        onFailure: () => Message.FailedCopy(),
      }),
    ),
);

export const CopyButton = Html.component({
  name: "CopyButton",
  props: Schema.Struct({ label: Schema.String, value: Schema.String }),
  model: Schema.Null,
  message: Message,
}).make({
  init: () => null,
  update: {
    ClickedCopy: ($) => $.run(Copy.make({ value: $.props.value })),
    SucceededCopy: ($) =>
      $.send(ToastProvider, succeeded($.props.label.replace("Copy", "Copied"))),
    FailedCopy: ($) => $.send(ToastProvider, failed("Could not copy")),
  },
  view: (h) =>
    h.button
      .class("hint")
      .attrs({ type: "button", "aria-label": h.props.label })
      .on("click", Message.ClickedCopy())
      .children("⧉"),
});
