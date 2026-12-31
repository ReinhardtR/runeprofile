import { Effect, Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { buttonClass } from "./button.ts";
import { CopyIcon } from "./icons.ts";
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

/** The label starts with "Copy", as in "Copy the name". */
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
      .class(buttonClass({ variant: "ghost", size: "smallIcon" }))
      .attrs({
        type: "button",
        "aria-label": h.props.label,
        title: h.props.label,
      })
      .on("click", Message.ClickedCopy())
      .children(CopyIcon(h).class("size-3.5")),
});
