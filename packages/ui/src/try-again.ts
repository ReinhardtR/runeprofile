import { Schema } from "effect";
import { Command, Query, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { buttonClass } from "./button.ts";

export const TryAgainButton = <M>(
  h: Html.H<M>,
  options: { readonly isAsking: boolean },
) =>
  h.button
    .attr("type", "button")
    .class(buttonClass())
    .disabled(options.isAsking)
    .children(options.isAsking ? "Loading…" : "Try again");

const Message = UiSchema.TaggedEnum({ Clicked: {} });

/** Asks again for what couldn't be loaded. */
export const tryAgainFor = (...targets: ReadonlyArray<Query.Target>) => {
  const AskAgain = Command.make("AskAgain", {}, () =>
    Query.invalidate(...targets),
  );
  return Html.component({
    name: "TryAgain",
    props: Schema.Struct({ isAsking: Schema.Boolean }),
    model: Schema.Null,
    message: Message,
  }).make({
    init: () => null,
    update: ($) => $.run(AskAgain.make().pipe(Command.asNoop)),
    view: (h) => TryAgainButton(h, h.props).on("click", Message.Clicked()),
  });
};
